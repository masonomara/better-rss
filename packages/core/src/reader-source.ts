export const READER_MIN_WORDS = 150;
export const FEED_FALLBACK_WORDS = 40;
export const EXTRACT_MIN_SCORE = 0.5;

export const SITE_MODES = ['auto', 'feed', 'browser'] as const;
export type SiteMode = (typeof SITE_MODES)[number];
export type ReaderSource = 'feed' | 'extracted' | 'browser';
export type ExtractionSummary = { ok: boolean; words: number; score: number };

export function siteMode(value: string | null | undefined): SiteMode {
  return SITE_MODES.find((mode) => mode === value) ?? 'auto';
}

export function shouldExtract(mode: SiteMode, feedWords: number): boolean {
  return mode === 'auto' && feedWords < READER_MIN_WORDS;
}

export function pickReaderSource(mode: SiteMode, feedWords: number, extraction: ExtractionSummary | null): ReaderSource {
  if (mode === 'browser') return 'browser';
  if (feedWords >= READER_MIN_WORDS) return 'feed';
  if (mode === 'auto' && extraction?.ok && extraction.score >= EXTRACT_MIN_SCORE && extraction.words > feedWords) {
    return 'extracted';
  }
  return feedWords >= FEED_FALLBACK_WORDS ? 'feed' : 'browser';
}

export function hasEnoughText(html: string | null | undefined): boolean {
  if (!html) return false;
  const words = html.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean);
  return words.length >= READER_MIN_WORDS;
}

export type ReaderBody = { html: string } | 'browser' | 'loading';

const hasText = (html: string) => html.replace(/<[^>]*>/g, ' ').trim() !== '';

// The feed's own text stands in while the article loads only if it's long enough; if the article fails, any feed text beats a spinner.
export function readerBody(
  article: { source: 'feed' | 'extracted'; html: string } | { source: 'browser' } | undefined,
  failed: boolean,
  feedHtml: string | null | undefined,
): ReaderBody {
  if (article) return article.source === 'browser' ? 'browser' : { html: article.html };
  const feed = feedHtml ?? '';
  if (hasEnoughText(feed)) return { html: feed };
  if (!failed) return 'loading';
  return hasText(feed) ? { html: feed } : 'browser';
}
