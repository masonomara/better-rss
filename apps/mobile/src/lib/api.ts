import type { Database, Json } from '@better-rss/server/database.types.ts';

export type FeedHealth = Database['public']['Enums']['feed_health'];
type FeedKind = 'article' | 'video' | 'podcast' | 'social';

type Fn = Database['public']['Functions'];

export type ItemCard = {
  id: number;
  feed_id: string;
  url: string | null;
  title: string;
  summary: string;
  image_url: string | null;
  published_at: string | null;
  sort_at: string;
  reader_ready: boolean;
  feed_title: string;
  feed_image_url: string | null;
  feed_kind: FeedKind;
  duration_s: number | null;
  media_url: string | null;
};
export type SavedCard = ItemCard & { saved_at: string; collection_id: string | null };

export const asItemCards = (rows: Fn['get_timeline']['Returns']): ItemCard[] => rows;
export const asSavedCards = (rows: Fn['get_saved']['Returns']): SavedCard[] => rows;

export type ReaderItem = {
  id: number;
  url: string | null;
  title: string;
  author: string | null;
  published_at: string | null;
  content_html: string | null;
  feed_title: string;
  first_seen_at: string;
};

export const asReaderItem = (row: Fn['get_reader']['Returns'][number]): ReaderItem => row;

export type FollowedFeed = {
  id: string;
  title: string;
  section: string | null;
  image_url: string | null;
  kind: FeedKind;
  health: FeedHealth;
  followed_at: string;
  url: string;
  site_url: string | null;
  is_private?: boolean;
};

export const asFollowedFeeds = (rows: Fn['get_follows']['Returns']): FollowedFeed[] => rows;

export type FeedCard = {
  id: string;
  title: string;
  section: string | null;
  description: string | null;
  image_url: string | null;
  kind: FeedKind;
  is_private?: boolean;
};

export const asFeedCards = (rows: Fn['search_feeds']['Returns']): FeedCard[] => rows;

export type Topic = { id: string; slug: string; name: string };

export const asTopics = (rows: Fn['explore_topics']['Returns']): Topic[] => rows;

export type FeedPage = FeedCard & {
  site_url: string | null;
  health: FeedHealth;
  last_success_at: string | null;
};

export const asFeedPage = (row: Fn['get_feed']['Returns'][number]): FeedPage => row;

export type TagRow = { id: string; name: string; feed_ids: string[] };

export const asTagRows = (rows: Fn['get_tags']['Returns']): TagRow[] => rows;

export type InputKind = 'feed' | 'page' | 'platform';

export type AddFeedResponse =
  | { result: 'found' | 'discovered'; input_kind: InputKind; feed: FeedCard }
  | { result: 'no_feed'; input_kind: InputKind; domain: string }
  | {
      result: 'error';
      reason: 'invalid_url' | 'rate_limited' | 'unreachable' | 'blocked';
      domain: string | null;
    };

export type ArticleResponse =
  | { source: 'feed' | 'extracted'; html: string; score: number | null }
  | { source: 'browser'; reason: 'site_rule' | 'no_content' | 'unreachable' | 'rate_limited' };

export type ImportResult = { followed: number; queued: number };

export const asImportResult = (value: Json): ImportResult => {
  const object = typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;
  return {
    followed: typeof object?.followed === 'number' ? object.followed : 0,
    queued: typeof object?.queued === 'number' ? object.queued : 0,
  };
};

export type ImportStatus = { queued: number; followed: number; no_feed: number; failed: number; unresolved: string[] };

export const asImportStatus = (row: Fn['get_import_status']['Returns'][number]): ImportStatus => row;

export type Collection = { id: string; name: string; icon: CollectionIcon; color: CollectionColor };

export const COLLECTION_ICONS = ['folder', 'book', 'star', 'flag', 'coffee', 'code', 'music', 'globe'] as const;
export const COLLECTION_COLORS = ['grey', 'orange', 'green', 'blue', 'purple', 'pink'] as const;
export type CollectionIcon = (typeof COLLECTION_ICONS)[number];
export type CollectionColor = (typeof COLLECTION_COLORS)[number];

export const asCollection = (row: { id: string; name: string; icon: string; color: string }): Collection => ({
  id: row.id,
  name: row.name,
  icon: COLLECTION_ICONS.find((icon) => icon === row.icon) ?? 'folder',
  color: COLLECTION_COLORS.find((color) => color === row.color) ?? 'grey',
});
