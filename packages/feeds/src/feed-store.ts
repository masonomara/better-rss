import type { Json } from './database.types.ts';
import type { FeedRow, ItemRow } from './feed-types.ts';
import type { Rpc } from './rpc.ts';
import type { FeedUpdate } from './schedule.ts';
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

type SavedFeed = FeedRow & {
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

function toOutcome(value: Json): { feedId: string; inserted: number } | null {
  const { feed_id: feedId, inserted } = asObject(value) ?? {};
  return typeof feedId === 'string' && typeof inserted === 'number' ? { feedId, inserted } : null;
}

export function feedStore(rpc: Rpc): FeedStore {
  return {
    claim: (limit) => rpc('claim_due_feeds', { p_limit: limit }),
    async find(url, userId) {
      const [row] = await rpc('find_feed', { p_url: url, p_user_id: userId });
      return row ?? null;
    },
    async save({ feed, items, aliases, feedId, ownerId }) {
      const data = await rpc('ingest_feed', {
        p_feed: feed,
        p_items: items,
        p_aliases: aliases,
        p_feed_id: feedId,
        p_owner_id: ownerId ?? undefined,
      });
      const outcome = toOutcome(data);
      if (!outcome) throw new Error('ingest_feed returned an unexpected payload');
      return outcome;
    },
    record: (feedId, update) => rpc('record_fetch', { p_feed_id: feedId, p_update: update }),
    moveUrl: (feedId, url) => rpc('move_feed_url', { p_feed_id: feedId, p_new_url: url }),
  };
}
