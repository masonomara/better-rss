import type { Json } from './database.types.ts';

export type RawItem = {
  guid?: string;
  link?: string;
  title?: string;
  html?: string;
  summaryHtml?: string;
  published?: string;
  updated?: string;
  author?: string;
  mediaImage?: string;
  mediaThumbnail?: string;
  categories?: string[];
  durationS?: number;
  enclosures: { url: string; type?: string }[];
};

export type RawFeed = {
  title?: string;
  siteUrl?: string;
  description?: string;
  image?: string;
  ttl?: number;
  categories?: string[];
  items: RawItem[];
};

export type FeedKind = 'article' | 'video' | 'podcast' | 'social';

export type FeedRow = {
  url: string;
  site_url: string | null;
  kind: FeedKind;
  title_raw: string;
  title: string;
  section: string | null;
  description: string | null;
  image_url: string | null;
  categories: string[];
};

export type ItemRow = {
  item_key: string;
  url: string | null;
  title: string;
  summary: string;
  content_html: string | null;
  image_url: string | null;
  author: string | null;
  reader_ready: boolean;
  media_url: string | null;
  media_type: string | null;
  duration_s: number | null;
  published_at: string | null;
  first_seen_at: string;
  sort_at: string;
};

export type InputKind = 'feed' | 'page' | 'platform';

export type AddFeedResponse =
  | {
      result: 'found' | 'discovered';
      input_kind: InputKind;
      feed: {
        id: string;
        title: string;
        section: string | null;
        description: string | null;
        image_url: string | null;
        kind: FeedKind;
        is_private: boolean;
      };
    }
  | { result: 'no_feed'; input_kind: InputKind; domain: string }
  | {
      result: 'error';
      reason: 'invalid_url' | 'rate_limited' | 'unreachable' | 'blocked';
      domain: string | null;
    };

export type JsonObject = { [key: string]: Json | undefined };

export function asObject(value: Json | undefined): JsonObject | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;
}

export function numberOr(value: Json | undefined, fallback: number): number {
  return typeof value === 'number' ? value : fallback;
}

export function stringsOf(value: Json | undefined): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export function parseJson(text: string): Json | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
