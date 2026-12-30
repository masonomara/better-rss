import { pickReaderSource, shouldExtract, type ExtractionSummary, type SiteMode } from './reader-source.ts';
import { Defuddle } from 'defuddle/node';
import { parseHTML } from 'linkedom';
import { ACCEPT_HTML, decodeBody, FetchError, safeFetch, type Fetcher } from './safe-fetch.ts';
import { plainText, sanitizeContent, wordCount } from './sanitize.ts';

export type ArticleResponse =
  | { source: 'feed' | 'extracted'; html: string; score: number | null }
  | { source: 'browser'; reason: 'site_rule' | 'no_content' | 'unreachable' | 'rate_limited' };

export type Extraction = {
  html: string;
  title: string;
  words: number;
  linkDensity: number;
  score: number;
  ms: number;
};

const FULL_ARTICLE_WORDS = 300;
const DUPLICATE_FIGCAPTION_MIN_WORDS = 80;
const DUPLICATE_SHINGLE_WORDS = 8;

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

export async function extract(html: string, url: string): Promise<Extraction> {
  const started = performance.now();
  const { document } = parseHTML(html);
  const result = await Defuddle(document, url, {
    useAsync: false,
    fetch: () => Promise.reject(new Error('Defuddle outbound fetch disabled')),
  });
  const clean = sanitizeContent(result.content ?? '', url);
  const deduped = stripDuplicateFigcaptions(clean.html);
  const words = wordCount(deduped);
  const linkDensity = linkDensityOf(deduped);
  const score = Math.min(1, words / FULL_ARTICLE_WORDS) * (1 - linkDensity);
  return { html: deduped, title: result.title ?? '', words, linkDensity, score, ms: performance.now() - started };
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

export type ArticleDeps = { store: ArticleStore; fetcher?: Fetcher; now?: () => number };

type Extracted = ExtractionSummary & { html: string | null };

function fresh(cached: ArticleSource['cached'], now: number): Extracted | null {
  if (!cached) return null;
  if (!cached.ok && now - Date.parse(cached.at) >= FAILED_TTL_MS) return null;
  return cached;
}

async function run(url: string, fetcher: Fetcher): Promise<ExtractionRecord> {
  const started = performance.now();
  try {
    const page = await fetcher(url, { accept: ACCEPT_HTML });
    const type = page.headers.get('content-type') ?? '';
    if (type && !/html|xml/i.test(type)) {
      return { ok: false, html: null, words: 0, link_density: 1, score: 0, ms: 0, reason: 'not_html' };
    }
    const result = await extract(decodeBody(page.bytes, type), page.url);
    if (result.words === 0) {
      return { ok: false, html: null, words: 0, link_density: 1, score: 0, ms: Math.round(result.ms), reason: 'empty' };
    }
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
    const reason = error instanceof FetchError ? (error.status ? `http_${error.status}` : error.reason) : 'extract_failed';
    return { ok: false, html: null, words: 0, link_density: 1, score: 0, ms: Math.round(performance.now() - started), reason };
  }
}

function answer(mode: SiteMode, feedHtml: string, feedWords: number, extraction: Extracted | null): ArticleResponse {
  const source = pickReaderSource(mode, feedWords, extraction);
  if (source === 'extracted' && extraction?.html) return { source, html: extraction.html, score: extraction.score };
  if (source === 'feed') return { source, html: feedHtml, score: extraction?.score ?? null };
  if (mode === 'browser') return { source: 'browser', reason: 'site_rule' };
  return { source: 'browser', reason: extraction ? 'unreachable' : 'no_content' };
}

export async function readArticle(itemId: number, userId: string, ip: string | null, deps: ArticleDeps): Promise<ArticleResponse> {
  const { store, fetcher = safeFetch, now = Date.now } = deps;
  const item = await store.source(itemId, userId);
  if (!item?.url) return { source: 'browser', reason: 'no_content' };

  if (item.kind !== 'article') return { source: 'browser', reason: 'no_content' };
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
