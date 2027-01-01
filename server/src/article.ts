import type { SupabaseClient } from '@supabase/supabase-js';
import { Defuddle } from 'defuddle/node';
import { parseHTML } from 'linkedom';
import type { Database } from './database.types.ts';
import { ACCEPT_HTML, decodeBody, FetchError, type Fetcher, safeFetch } from './safe-fetch.ts';
import { plainText, READER_MIN_WORDS, sanitizeContent, wordCount } from './sanitize.ts';
import { unwrap } from './store.ts';

const SITE_MODES = ['auto', 'feed', 'browser'] as const;
type SiteMode = (typeof SITE_MODES)[number];

function siteMode(value: string | null | undefined): SiteMode {
  return SITE_MODES.find((mode) => mode === value) ?? 'auto';
}

const FEED_FALLBACK_WORDS = 40;
const EXTRACT_MIN_SCORE = 0.5;
/** An extraction this long gets full marks for length in its score. */
const FULL_ARTICLE_WORDS = 300;

type ReaderSource = 'feed' | 'extracted' | 'browser';
type ExtractionSummary = { ok: boolean; words: number; score: number };

function shouldExtract(mode: SiteMode, feedWords: number): boolean {
  return mode === 'auto' && feedWords < READER_MIN_WORDS;
}

const SHORT_EXTRACT_MIN_QUALITY = 0.65; // linkDensity <= 0.35
const COMPLETE_SHORT_FEED_MIN_WORDS = 10;

function pickReaderSource(mode: SiteMode, feedWords: number, extraction: ExtractionSummary | null): ReaderSource {
  if (mode === 'browser') return 'browser';
  if (mode === 'feed') return feedWords > 0 ? 'feed' : 'browser';
  if (feedWords >= READER_MIN_WORDS) return 'feed';
  if (extraction?.ok) {
    const cleanShort =
      extraction.words >= FEED_FALLBACK_WORDS &&
      extraction.score >= Math.min(1, extraction.words / FULL_ARTICLE_WORDS) * SHORT_EXTRACT_MIN_QUALITY;
    if (extraction.words > feedWords && (extraction.score >= EXTRACT_MIN_SCORE || cleanShort)) {
      return 'extracted';
    }
    if (feedWords >= COMPLETE_SHORT_FEED_MIN_WORDS && extraction.words <= feedWords * 1.25) {
      return 'feed';
    }
  }
  return feedWords >= FEED_FALLBACK_WORDS ? 'feed' : 'browser';
}

export type ArticleResponse =
  | { source: 'feed' | 'extracted'; html: string; score: number | null }
  | { source: 'browser'; reason: 'site_rule' | 'no_content' | 'unreachable' | 'rate_limited' };

type Extraction = {
  html: string;
  title: string;
  words: number;
  linkDensity: number;
  score: number;
  ms: number;
};

const DUPLICATE_FIGCAPTION_MIN_WORDS = 80;
const DUPLICATE_SHINGLE_WORDS = 8;

/** Some Ghost themes put the article's opening text in the hero image's figcaption too, so the Reader showed it
 * twice. Drops a figcaption over 80 words when at least half of its 8-word runs also appear in the rest of the page. */
function stripDuplicateFigcaptions(html: string): string {
  return html.replace(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/gi, (full, inner: string) => {
    if (wordCount(inner) <= DUPLICATE_FIGCAPTION_MIN_WORDS) return full;
    const captionWords = plainText(inner).toLowerCase().split(/\s+/).filter(Boolean);
    const restText = plainText(html.replace(full, '')).toLowerCase().replace(/\s+/g, ' ').trim();
    if (!restText) return full;
    const slices: string[] = [];
    for (let i = 0; i + DUPLICATE_SHINGLE_WORDS <= captionWords.length; i += DUPLICATE_SHINGLE_WORDS) {
      slices.push(captionWords.slice(i, i + DUPLICATE_SHINGLE_WORDS).join(' '));
    }
    if (slices.length === 0) return full;
    const hits = slices.filter((slice) => restText.includes(slice)).length;
    return hits * 2 >= slices.length ? '' : full;
  });
}

function linkDensityOf(html: string): number {
  const text = plainText(html);
  if (!text) return 1;
  const linked = [...html.matchAll(/<a\b[^>]*>(.*?)<\/a>/gis)].map((match) => plainText(match[1])).join(' ');
  return Math.min(linked.length / text.length, 1);
}

async function extract(html: string, url: string): Promise<Extraction> {
  const started = performance.now();
  const { document } = parseHTML(html);
  const result = await Defuddle(document, url, {
    useAsync: false,
    fetch: () => Promise.reject(new Error('Defuddle outbound fetch disabled')),
  });
  const content = stripDuplicateFigcaptions(sanitizeContent(result.content ?? '', url).html);
  const words = wordCount(content);
  const linkDensity = linkDensityOf(content);
  const score = Math.min(1, words / FULL_ARTICLE_WORDS) * (1 - linkDensity);
  return { html: content, title: result.title ?? '', words, linkDensity, score, ms: performance.now() - started };
}

export const FAILED_TTL_MS = 24 * 60 * 60 * 1000;

export type ArticleSource = {
  url: string | null;
  kind: string;
  contentHtml: string | null;
  mode: SiteMode;
  cached: (ExtractionSummary & { html: string | null; at: string }) | null;
};

export type ExtractionRecord = {
  ok: boolean;
  html: string | null;
  words: number;
  link_density: number;
  score: number;
  ms: number;
  reason: string | null;
};

export type ArticleStore = {
  source(itemId: number, userId: string): Promise<ArticleSource | null>;
  allow(userId: string, ip: string | null): Promise<boolean>;
  record(itemId: number, result: ExtractionRecord): Promise<void>;
};

export type ArticleDeps = { store: ArticleStore; fetcher?: Fetcher; now?: () => Date };

type Extracted = ExtractionSummary & { html: string | null };

function fresh(cached: ArticleSource['cached'], now: Date): Extracted | null {
  if (!cached) return null;
  if (!cached.ok && now.getTime() - Date.parse(cached.at) >= FAILED_TTL_MS) return null;
  return cached;
}

const failedExtraction = (reason: string, ms: number): ExtractionRecord => ({
  ok: false,
  html: null,
  words: 0,
  link_density: 1,
  score: 0,
  ms,
  reason,
});

async function run(url: string, fetcher: Fetcher): Promise<ExtractionRecord> {
  const started = performance.now();
  try {
    const page = await fetcher(url, { accept: ACCEPT_HTML });
    const type = page.headers.get('content-type') ?? '';
    if (type && !/html|xml/i.test(type)) return failedExtraction('not_html', 0);
    const result = await extract(decodeBody(page.bytes, type), page.url);
    if (result.words === 0) return failedExtraction('empty', Math.round(result.ms));
    return {
      ok: true,
      html: result.html,
      words: result.words,
      link_density: result.linkDensity,
      score: result.score,
      ms: Math.round(result.ms),
      reason: null,
    };
  } catch (error) {
    const reason =
      error instanceof FetchError ? (error.status ? `http_${error.status}` : error.reason) : 'extract_failed';
    return failedExtraction(reason, Math.round(performance.now() - started));
  }
}

function answer(mode: SiteMode, feedHtml: string, feedWords: number, extraction: Extracted | null): ArticleResponse {
  const source = pickReaderSource(mode, feedWords, extraction);
  if (source === 'extracted' && extraction?.html) return { source, html: extraction.html, score: extraction.score };
  if (source === 'feed') return { source, html: feedHtml, score: extraction?.score ?? null };
  if (mode === 'browser') return { source: 'browser', reason: 'site_rule' };
  return { source: 'browser', reason: extraction ? 'unreachable' : 'no_content' };
}

export async function readArticle(
  itemId: number,
  userId: string,
  ip: string | null,
  deps: ArticleDeps,
): Promise<ArticleResponse> {
  const { store, fetcher = safeFetch, now = () => new Date() } = deps;
  const item = await store.source(itemId, userId);
  if (!item?.url || item.kind !== 'article') return { source: 'browser', reason: 'no_content' };
  const feedHtml = item.contentHtml ?? '';
  const feedWords = wordCount(feedHtml);

  let extraction = fresh(item.cached, now());
  if (!extraction && shouldExtract(item.mode, feedWords)) {
    if (!(await store.allow(userId, ip))) {
      const fallback = answer(item.mode, feedHtml, feedWords, null);
      return fallback.source === 'browser' ? { source: 'browser', reason: 'rate_limited' } : fallback;
    }
    const record = await run(item.url, fetcher);
    await store.record(itemId, record);
    extraction = record;
  }
  return answer(item.mode, feedHtml, feedWords, extraction);
}

export function supabaseArticleStore(db: SupabaseClient<Database>): ArticleStore {
  return {
    async source(itemId, userId) {
      const data = unwrap(await db.rpc('article_source', { p_item_id: itemId, p_user_id: userId }).maybeSingle());
      if (!data) return null;
      return {
        url: data.url,
        kind: data.kind,
        contentHtml: data.content_html,
        mode: siteMode(data.mode),
        cached:
          data.cached_ok === null
            ? null
            : {
                ok: data.cached_ok,
                html: data.cached_html,
                words: data.cached_words ?? 0,
                score: data.cached_score ?? 0,
                at: data.cached_at ?? new Date(0).toISOString(),
              },
      };
    },
    async allow(userId, ip) {
      const data = unwrap(await db.rpc('allow_article', { p_user_id: userId, p_ip: ip ?? undefined }));
      return data === true;
    },
    async record(itemId, result) {
      unwrap(await db.rpc('record_extraction', { p_item_id: itemId, p_result: result }));
    },
  };
}
