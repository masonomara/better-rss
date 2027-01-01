import type { FeedKind, FeedRow, ItemRow, RawFeed, RawItem } from './types.ts';
import { absoluteUrl, hostLabel, normalizeUrl } from './url.ts';
import { needsExtraction, plainText, sanitizeContent, truncate } from './sanitize.ts';

export const BACKFILL_WINDOW_MS = 48 * 60 * 60 * 1000;

export function parseDate(raw: string | Date | undefined | null): Date | null {
  if (!raw) return null;
  const time = raw instanceof Date ? raw.getTime() : Date.parse(String(raw).trim());
  if (Number.isNaN(time)) return null;
  const date = new Date(time);
  return date.getUTCFullYear() < 1995 ? null : date;
}

export function sortAt(publishedAt: Date | null, firstSeenAt: Date, windowMs = BACKFILL_WINDOW_MS): Date {
  if (publishedAt && publishedAt.getTime() < firstSeenAt.getTime() - windowMs) return publishedAt;
  return firstSeenAt;
}

export function pickItemImage(candidates: {
  mediaImage?: string | null;
  mediaThumbnail?: string | null;
  enclosureImage?: string | null;
  firstContentImage?: string | null;
}): string | null {
  return (
    candidates.mediaImage ||
    candidates.mediaThumbnail ||
    candidates.enclosureImage ||
    candidates.firstContentImage ||
    null
  );
}

function tally(values: (string | null | undefined)[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function resolveLink(link: string | undefined, baseUrl: string): string | null {
  if (!link) return null;
  try {
    return normalizeUrl(new URL(link, baseUrl).toString());
  } catch {
    return null;
  }
}

export async function assignItemKeys(items: RawItem[], baseUrl: string): Promise<string[]> {
  const links = items.map((item) => resolveLink(item.link, baseUrl));
  const guidCounts = tally(items.map((item) => item.guid?.trim()));
  const linkCounts = tally(links);
  return Promise.all(
    items.map(async (item, index) => {
      const guid = item.guid?.trim();
      if (guid && guidCounts.get(guid) === 1) return `g:${guid}`;
      const link = links[index];
      if (link && linkCounts.get(link) === 1) return `l:${link}`;
      const material = [item.title ?? '', item.published ?? '', item.summaryHtml ?? ''].join('\u0000');
      return `h:${await sha256Hex(material)}`;
    }),
  );
}

const SPLIT = /\s*[|–—»]\s*|\s+-{1,2}\s+|\s+>\s+|:\s+/;
const NOISE = /^(rss|atom|xml|feeds?)(\s+(rss|atom|xml|feeds?))*$/i;
const BARE_DOMAIN = /^[\w-]+(\.[\w-]+)+$/;
const compact = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

export function cleanFeedTitle(raw: string, siteUrl: string): { publication: string; section: string | null } {
  const text = plainText(raw);
  const host = hostLabel(siteUrl);
  const namesSite = (segment: string) => {
    const c = compact(segment);
    return c.length > 2 && (c === host || host.includes(c) || c.includes(host));
  };

  const segments = text
    .split(SPLIT)
    .map((s) => s.trim())
    .filter(Boolean);
  const kept = segments.filter((s) => !NOISE.test(s) && !BARE_DOMAIN.test(s));

  if (kept.length === 0) {
    return { publication: new URL(siteUrl).hostname.replace(/^www\./, ''), section: null };
  }

  const named = kept.findIndex(namesSite);
  if (named === -1) {
    const domain = segments.find((s) => BARE_DOMAIN.test(s) && namesSite(s));
    if (domain) return { publication: domain, section: kept.join(' · ') };
  }

  const pubIndex = named === -1 ? 0 : named;
  const section = kept.filter((_, i) => i !== pubIndex).join(' · ') || null;
  return { publication: kept[pubIndex] ?? text, section };
}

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

const MEDIA_PATH = /\.(mp3|m4a|m4b|aac|ogg|oga|opus|wav|flac|mp4|m4v|mov)$/i;
const MAX_DURATION_S = 24 * 60 * 60;

export function pickMedia(enclosures: RawItem['enclosures'], base: string): { url: string; type: string | null } | null {
  const typed = (prefix: string) => enclosures.find((e) => e.type?.toLowerCase().startsWith(prefix));
  const untyped = () =>
    enclosures.find((e) => {
      if (e.type) return false;
      try {
        return MEDIA_PATH.test(new URL(e.url, base).pathname);
      } catch {
        return false;
      }
    });
  const chosen = typed('audio/') ?? typed('video/') ?? untyped();
  // absoluteUrl, not normalizeUrl: keep tracking-redirect query strings intact. Upgrade http to https:
  // ATS blocks plain-http AVPlayer loads (NSAllowsArbitraryLoadsForMedia only covers encrypted media),
  // and podcast hosts almost all serve both.
  const url = chosen ? absoluteUrl(chosen.url, base)?.replace(/^http:/, 'https:') : null;
  return chosen && url ? { url, type: chosen.type?.toLowerCase() ?? null } : null;
}

export const cleanDuration = (seconds: number | undefined): number | null =>
  seconds !== undefined && Number.isFinite(seconds) && seconds >= 1 && seconds <= MAX_DURATION_S ? Math.round(seconds) : null;

function detectKind(feedUrl: string, items: RawItem[]): FeedKind {
  if (/youtube\.com\/feeds\/videos\.xml/.test(feedUrl)) return 'video';
  const media = items.filter((item) => pickMedia(item.enclosures, feedUrl)).length;
  return items.length > 0 && media / items.length >= 0.5 ? 'podcast' : 'article';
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
    const media = pickMedia(item.enclosures, base);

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
      media_url: media?.url ?? null,
      media_type: media?.type ?? null,
      duration_s: cleanDuration(item.durationS),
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

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
