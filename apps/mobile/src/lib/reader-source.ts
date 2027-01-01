const READER_MIN_WORDS = 150;

function hasEnoughText(html: string | null | undefined): boolean {
  if (!html) return false;
  const words = html
    .replace(/<[^>]*>/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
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
