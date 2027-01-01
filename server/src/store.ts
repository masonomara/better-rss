import type { Database, Json } from './database.types.ts';
import type { FeedRow, ItemRow } from './types.ts';
import { asObject } from './util.ts';
import type { FeedUpdate } from './schedule.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ArticleStore } from './article.ts';
import type { DurationStore } from './durations.ts';
import type { ImportStore } from './importer.ts';
import type { TaggerStore } from './classify.ts';

const SITE_MODES = ['auto', 'feed', 'browser'] as const;
export type SiteMode = (typeof SITE_MODES)[number];

function siteMode(value: string | null | undefined): SiteMode {
  return SITE_MODES.find((mode) => mode === value) ?? 'auto';
}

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
  find(url: string, userId?: string): Promise<DueFeed | null>;
  save(
    feed: SavedFeed,
    items: ItemRow[],
    aliases: string[],
    feedId?: string,
    ownerId?: string | null,
  ): Promise<{ feedId: string; inserted: number }>;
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

// Supabase reports failures in the result instead of throwing; turn them into a thrown Error and return the data.
function unwrap<R extends { data: unknown; error: { message: string; code: string } | null }>(
  result: R,
): Extract<R, { error: null }>['data'] {
  if (result.error) throw new Error(`${result.error.message} (${result.error.code})`);
  return result.data;
}

export function supabaseStore(db: SupabaseClient<Database>): FeedStore {
  return {
    async find(url, userId) {
      return unwrap(await db.rpc('find_feed', { p_url: url, p_user_id: userId }).maybeSingle());
    },
    async save(feed, items, aliases, feedId, ownerId) {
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

export function supabaseTaggerStore(db: SupabaseClient<Database>): TaggerStore {
  return {
    async claim(limit) {
      return unwrap(await db.rpc('claim_untagged_feeds', { p_limit: limit }));
    },
    async topics() {
      return unwrap(await db.rpc('topic_names'));
    },
    async record(feedId, result, model) {
      unwrap(await db.rpc('record_tagging', { p_feed_id: feedId, p_result: { ...result, model } }));
    },
  };
}

export function supabaseArticleStore(db: SupabaseClient<Database>): ArticleStore {
  return {
    async source(itemId, userId) {
      const data = unwrap(await db.rpc('article_source', { p_item_id: itemId, p_user_id: userId }).maybeSingle());
      if (!data) return null;
      return {
        url: data.url,
        kind: data.kind,
        contentHtml: data.content_html,
        mode: siteMode(data.mode),
        cached:
          data.cached_ok === null
            ? null
            : {
                ok: data.cached_ok,
                html: data.cached_html,
                words: data.cached_words ?? 0,
                score: data.cached_score ?? 0,
                at: data.cached_at ?? new Date(0).toISOString(),
              },
      };
    },
    async allow(userId, ip) {
      const data = unwrap(await db.rpc('allow_article', { p_user_id: userId, p_ip: ip ?? undefined }));
      return data === true;
    },
    async record(itemId, result) {
      unwrap(await db.rpc('record_extraction', { p_item_id: itemId, p_result: result }));
    },
  };
}

export function supabaseDurationStore(db: SupabaseClient<Database>): DurationStore {
  return {
    async missing(limit) {
      const data = unwrap(await db.rpc('videos_missing_duration', { p_limit: limit }));
      return data.flatMap((row) => (row.url ? [{ id: row.id, url: row.url }] : []));
    },
    async record(rows) {
      unwrap(await db.rpc('record_durations', { p_rows: rows }));
    },
  };
}

export function supabaseImportStore(db: SupabaseClient<Database>): ImportStore {
  return {
    async claim(limit) {
      return unwrap(await db.rpc('claim_imports', { p_limit: limit }));
    },
    async finish(id, status, feedId) {
      unwrap(await db.rpc('finish_import', { p_id: id, p_status: status, p_feed_id: feedId ?? undefined }));
    },
  };
}
