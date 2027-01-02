const READER_MIN_WORDS = 150;

const wordCount = (html: string): number =>
  html
    .replace(/<[^>]*>/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;

export type ReaderBody = { html: string } | 'browser' | 'loading';

// The feed's own text stands in while the article loads only if it's long enough; if the article fails, any feed text beats a spinner.
export function readerBody(
  article: { source: 'feed' | 'extracted'; html: string } | { source: 'browser' } | undefined,
  failed: boolean,
  feedHtml: string | null | undefined,
): ReaderBody {
  if (article) return article.source === 'browser' ? 'browser' : { html: article.html };
  const feed = feedHtml ?? '';
  const words = wordCount(feed);
  if (words >= READER_MIN_WORDS) return { html: feed };
  if (!failed) return 'loading';
  return words > 0 ? { html: feed } : 'browser';
}
