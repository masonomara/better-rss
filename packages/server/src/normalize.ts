import { BACKFILL_WINDOW_MS, parseDate, sortAt } from './dates.ts';
import { pickItemImage } from './images.ts';
import { assignItemKeys } from './item-key.ts';
import { sanitizeContent } from './sanitize.ts';
import { needsExtraction, plainText, truncate } from './text.ts';
import { cleanFeedTitle } from './title.ts';
import type { FeedKind, FeedRow, ItemRow, RawFeed, RawItem } from '@better-rss/core/types.ts';
import { absoluteUrl } from '@better-rss/core/url.ts';

export const MAX_ITEMS_PER_INGEST = 200;
export const MAX_SUMMARY_CHARS = 300;
export const MAX_FEED_CATEGORIES = 10;
const MAX_CATEGORY_CHARS = 40;

export type NormalizeContext = {
  feedUrl: string;
  fetchedAt: Date;
  firstIngest?: boolean;
  site?: { url?: string; title?: string | null; ogImage?: string | null };
};

function detectKind(feedUrl: string, items: RawItem[]): FeedKind {
  if (/youtube\.com\/feeds\/videos\.xml/.test(feedUrl)) return 'video';
  const audio = items.filter((item) => item.enclosures.some((e) => e.type?.startsWith('audio/'))).length;
  return items.length > 0 && audio / items.length >= 0.5 ? 'podcast' : 'article';
}

export function topCategories(feed: RawFeed): string[] {
  const counts = new Map<string, { label: string; weight: number }>();
  const add = (raw: string, weight: number) => {
    const label = plainText(raw);
    if (!label || label.length > MAX_CATEGORY_CHARS) return;
    const key = label.toLowerCase();
    const entry = counts.get(key) ?? { label, weight: 0 };
    entry.weight += weight;
    counts.set(key, entry);
  };
  for (const category of feed.categories ?? []) add(category, 5);
  for (const item of feed.items) for (const category of item.categories ?? []) add(category, 1);
  return [...counts.values()]
    .sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label))
    .slice(0, MAX_FEED_CATEGORIES)
    .map((entry) => entry.label);
}

const publishedTime = (item: RawItem): number => parseDate(item.published ?? item.updated)?.getTime() ?? 0;

export async function normalizeFeed(
  raw: RawFeed,
  context: NormalizeContext,
): Promise<{ feed: FeedRow; items: ItemRow[] }> {
  const siteUrl = absoluteUrl(raw.siteUrl, context.feedUrl) ?? context.site?.url ?? new URL(context.feedUrl).origin;
  const titleRaw = plainText(raw.title) || context.site?.title || '';
  const { publication, section } = cleanFeedTitle(titleRaw, siteUrl);
  const kind = detectKind(context.feedUrl, raw.items);

  const recent = [...raw.items].sort((a, b) => publishedTime(b) - publishedTime(a)).slice(0, MAX_ITEMS_PER_INGEST);
  const keys = await assignItemKeys(recent, siteUrl);

  const backfillWindow = context.firstIngest ? 0 : BACKFILL_WINDOW_MS;
  const seen = new Set<string>();
  const items: ItemRow[] = [];
  recent.forEach((item, index) => {
    const key = keys[index];
    if (key === undefined || seen.has(key)) return;
    seen.add(key);

    const link = absoluteUrl(item.link, siteUrl);
    const base = link ?? siteUrl;
    const content = item.html ? sanitizeContent(item.html, base) : null;
    const published = parseDate(item.published) ?? parseDate(item.updated);

    items.push({
      item_key: key,
      url: link,
      title: plainText(item.title),
      summary: truncate(plainText(item.summaryHtml ?? item.html), MAX_SUMMARY_CHARS),
      content_html: content?.html || null,
      image_url: pickItemImage({
        mediaImage: absoluteUrl(item.mediaImage, base),
        mediaThumbnail: absoluteUrl(item.mediaThumbnail, base),
        enclosureImage: absoluteUrl(item.enclosures.find((e) => e.type?.startsWith('image/'))?.url, base),
        firstContentImage: content?.firstImage,
      }),
      reader_ready: kind === 'article' && !needsExtraction(content?.html),
      author: item.author ? plainText(item.author) || null : null,
      published_at: published?.toISOString() ?? null,
      first_seen_at: context.fetchedAt.toISOString(),
      sort_at: sortAt(published, context.fetchedAt, backfillWindow).toISOString(),
    });
  });

  return {
    feed: {
      url: context.feedUrl,
      site_url: siteUrl,
      kind,
      title_raw: titleRaw,
      title: publication,
      section,
      description: plainText(raw.description) || null,
      image_url: absoluteUrl(raw.image, siteUrl) ?? context.site?.ogImage ?? null,
      categories: topCategories(raw),
    },
    items,
  };
}
