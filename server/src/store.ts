import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from './database.types.ts';
import type { FeedUpdate } from './schedule.ts';
import type { FeedRow, ItemRow } from './types.ts';
import { asObject } from './util.ts';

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
  owner_id: string | null;
};

export type SavedFeed = FeedRow & {
  etag: string | null;
  last_modified: string | null;
  content_hash: string;
  last_status: number;
};

export type FeedStore = {
  /** Leases up to `limit` feeds that are due a refresh. */
  claim(limit: number): Promise<DueFeed[]>;
  find(url: string, userId?: string): Promise<DueFeed | null>;
  save(input: {
    feed: SavedFeed;
    items: ItemRow[];
    aliases: string[];
    feedId?: string;
    ownerId?: string | null;
  }): Promise<{ feedId: string; inserted: number }>;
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

// Postgres counts come back as bigint; read followers as a number once, here.
const dueFeed = (row: DueFeed): DueFeed => ({ ...row, followers: Number(row.followers) });

// Supabase reports failures in the result instead of throwing; turn them into a thrown Error and return the data.
export function unwrap<R extends { data: unknown; error: { message: string; code: string } | null }>(
  result: R,
): Extract<R, { error: null }>['data'] {
  if (result.error) throw new Error(`${result.error.message} (${result.error.code})`);
  return result.data;
}

export function supabaseStore(db: SupabaseClient<Database>): FeedStore {
  return {
    async claim(limit) {
      return unwrap(await db.rpc('claim_due_feeds', { p_limit: limit })).map(dueFeed);
    },
    async find(url, userId) {
      const row = unwrap(await db.rpc('find_feed', { p_url: url, p_user_id: userId }).maybeSingle());
      return row ? dueFeed(row) : null;
    },
    async save({ feed, items, aliases, feedId, ownerId }) {
      const data = unwrap(
        await db.rpc('ingest_feed', {
          p_feed: feed,
          p_items: items,
          p_aliases: aliases,
          p_feed_id: feedId,
          p_owner_id: ownerId ?? undefined,
        }),
      );
      const outcome = toOutcome(data);
      if (!outcome) throw new Error('ingest_feed returned an unexpected payload');
      return { feedId: outcome.feed_id, inserted: outcome.inserted };
    },
    async record(feedId, update) {
      unwrap(await db.rpc('record_fetch', { p_feed_id: feedId, p_update: update }));
    },
    async moveUrl(feedId, url) {
      return unwrap(await db.rpc('move_feed_url', { p_feed_id: feedId, p_new_url: url }));
    },
  };
}
