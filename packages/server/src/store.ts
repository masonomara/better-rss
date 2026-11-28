import type { Database, Json } from '@better-rss/core/database.types.ts';
import type { FeedRow, ItemRow } from '@better-rss/core/types.ts';
import type { FeedUpdate } from '@better-rss/core/schedule.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { asObject } from '@better-rss/core/json.ts';
import type { TaggerStore } from './tagger.ts';

export type DueFeed = {
  id: string;
  url: string;
  etag: string | null;
  last_modified: string | null;
  content_hash: string | null;
  last_fetched_at: string | null;
  fetch_interval_s: number;
  consecutive_errors: number;
  gone_since: string | null;
  fetch_ms_avg: number | null;
  redirect_url: string | null;
  redirect_hits: number;
  followers: number;
};

export const asDueFeeds = (rows: Database['public']['Functions']['claim_due_feeds']['Returns']): DueFeed[] => rows;

export type SavedFeed = FeedRow & {
  etag: string | null;
  last_modified: string | null;
  content_hash: string;
  last_status: number;
};

export type FeedStore = {
  find(url: string): Promise<DueFeed | null>;
  save(feed: SavedFeed, items: ItemRow[], aliases: string[], feedId?: string): Promise<{ feedId: string; inserted: number }>;
  record(feedId: string, update: FeedUpdate): Promise<void>;
  moveUrl(feedId: string, url: string): Promise<string>;
};

type Outcome = { feed_id: string; inserted: number };

function toOutcome(value: Json): Outcome | null {
  const object = asObject(value);
  if (!object) return null;
  const { feed_id: feedId, inserted } = object;
  return typeof feedId === 'string' && typeof inserted === 'number' ? { feed_id: feedId, inserted } : null;
}

const failure = (error: { message: string; code: string }) => new Error(`${error.message} (${error.code})`);

export function supabaseStore(db: SupabaseClient<Database>): FeedStore {
  return {
    async find(url) {
      const { data, error } = await db.rpc('find_feed', { p_url: url }).maybeSingle();
      if (error) throw failure(error);
      return data;
    },
    async save(feed, items, aliases, feedId) {
      const { data, error } = await db.rpc('ingest_feed', {
        p_feed: feed,
        p_items: items,
        p_aliases: aliases,
        p_feed_id: feedId,
      });
      if (error) throw failure(error);
      const outcome = toOutcome(data);
      if (!outcome) throw new Error('ingest_feed returned an unexpected payload');
      return { feedId: outcome.feed_id, inserted: outcome.inserted };
    },
    async record(feedId, update) {
      const { error } = await db.rpc('record_fetch', { p_feed_id: feedId, p_update: update });
      if (error) throw failure(error);
    },
    async moveUrl(feedId, url) {
      const { data, error } = await db.rpc('move_feed_url', { p_feed_id: feedId, p_new_url: url });
      if (error) throw failure(error);
      return data;
    },
  };
}

export function supabaseTaggerStore(db: SupabaseClient<Database>): TaggerStore {
  return {
    async claim(limit) {
      const { data, error } = await db.rpc('claim_untagged_feeds', { p_limit: limit });
      if (error) throw failure(error);
      return data;
    },
    async topics() {
      const { data, error } = await db.rpc('topic_names');
      if (error) throw failure(error);
      return data;
    },
    async record(feedId, result, model) {
      const { error } = await db.rpc('record_tagging', { p_feed_id: feedId, p_result: { ...result, model } });
      if (error) throw failure(error);
    },
  };
}
