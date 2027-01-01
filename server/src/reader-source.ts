export const READER_MIN_WORDS = 150;
export const FEED_FALLBACK_WORDS = 40;
export const EXTRACT_MIN_SCORE = 0.5;
/** An extraction this long gets full marks for length in its score. */
export const FULL_ARTICLE_WORDS = 300;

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

const SHORT_EXTRACT_MIN_QUALITY = 0.65; // linkDensity <= 0.35
const COMPLETE_SHORT_FEED_MIN_WORDS = 10;

export function pickReaderSource(mode: SiteMode, feedWords: number, extraction: ExtractionSummary | null): ReaderSource {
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
