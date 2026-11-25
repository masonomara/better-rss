import type { Database } from './database.types.ts';
import type { FeedHealth } from './schedule.ts';
import type { FeedKind } from './types.ts';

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
};

export const asFollowedFeeds = (rows: Fn['get_follows']['Returns']): FollowedFeed[] => rows;

export type FeedCard = {
  id: string;
  title: string;
  section: string | null;
  description: string | null;
  image_url: string | null;
  kind: FeedKind;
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
