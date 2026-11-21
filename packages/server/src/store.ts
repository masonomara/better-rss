import type { Database, Json } from '@better-rss/core/database.types.ts';
import type { FeedRow, ItemRow } from '@better-rss/core/types.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { asObject } from './json.ts';

export type KnownFeed = {
  id: string;
  url: string;
  etag: string | null;
  last_modified: string | null;
  content_hash: string | null;
};

export type SavedFeed = FeedRow & {
  etag: string | null;
  last_modified: string | null;
  content_hash: string;
  last_status: number;
};

export type FeedStore = {
  find(url: string): Promise<KnownFeed | null>;
  save(feed: SavedFeed, items: ItemRow[], aliases: string[]): Promise<{ feedId: string; inserted: number }>;
  touch(feedId: string, status: number): Promise<{ title: string; url: string; total: number }>;
};

type Outcome = { feed_id: string; inserted: number };

function toOutcome(value: Json): Outcome | null {
  const object = asObject(value);
  if (!object) return null;
  const { feed_id: feedId, inserted } = object;
  return typeof feedId === 'string' && typeof inserted === 'number' ? { feed_id: feedId, inserted } : null;
}

export function supabaseStore(db: SupabaseClient<Database>): FeedStore {
  return {
    async find(url) {
      const { data, error } = await db.rpc('find_feed', { p_url: url }).maybeSingle();
      if (error) throw new Error(`${error.message} (${error.code})`);
      return data;
    },
    async save(feed, items, aliases) {
      const { data, error } = await db.rpc('ingest_feed', { p_feed: feed, p_items: items, p_aliases: aliases });
      if (error) throw new Error(`${error.message} (${error.code})`);
      const outcome = toOutcome(data);
      if (!outcome) throw new Error('ingest_feed returned an unexpected payload');
      return { feedId: outcome.feed_id, inserted: outcome.inserted };
    },
    async touch(feedId, status) {
      const { data, error } = await db.rpc('touch_feed', { p_feed_id: feedId, p_status: status }).single();
      if (error) throw new Error(`${error.message} (${error.code})`);
      return data;
    },
  };
}
