import type { TaggerStore, UntaggedFeed } from '@better-rss/server/classify.ts';
import type { DueFeed, FeedStore } from '@better-rss/server/store.ts';
import type { PGlite } from '@electric-sql/pglite';
import { as } from './harness.ts';

type Outcome = { feed_id: string; inserted: number };

export function pgliteStore(db: PGlite): FeedStore {
  const service = <T>(run: () => Promise<T>) => as(db, { role: 'service_role' }, run);
  return {
    async claim(limit) {
      const result = await service(() => db.query<DueFeed>('select * from public.claim_due_feeds($1)', [limit]));
      return result.rows.map((row) => ({ ...row, followers: Number(row.followers) }));
    },
    async find(url, userId) {
      const result = await service(() =>
        db.query<DueFeed>('select * from public.find_feed($1, $2)', [url, userId ?? null]),
      );
      const row = result.rows[0];
      return row ? { ...row, followers: Number(row.followers) } : null;
    },
    async save({ feed, items, aliases, feedId, ownerId }) {
      const result = await service(() =>
        db.query<{ ingest_feed: Outcome }>('select public.ingest_feed($1, $2, $3, $4, $5) as ingest_feed', [
          JSON.stringify(feed),
          JSON.stringify(items),
          aliases,
          feedId ?? null,
          ownerId ?? null,
        ]),
      );
      const outcome = result.rows[0]?.ingest_feed;
      if (!outcome) throw new Error('no outcome');
      return { feedId: outcome.feed_id, inserted: outcome.inserted };
    },
    async record(feedId, update) {
      await service(() => db.query('select public.record_fetch($1, $2)', [feedId, JSON.stringify(update)]));
    },
    async moveUrl(feedId, url) {
      const result = await service(() =>
        db.query<{ move_feed_url: string }>('select public.move_feed_url($1, $2) as move_feed_url', [feedId, url]),
      );
      const moved = result.rows[0]?.move_feed_url;
      if (!moved) throw new Error('no target');
      return moved;
    },
  };
}

export function pgliteTaggerStore(db: PGlite): TaggerStore {
  const service = <T>(run: () => Promise<T>) => as(db, { role: 'service_role' }, run);
  return {
    async claim(limit) {
      const result = await service(() =>
        db.query<UntaggedFeed>('select * from public.claim_untagged_feeds($1)', [limit]),
      );
      return result.rows;
    },
    async topics() {
      const result = await service(() =>
        db.query<{ slug: string; name: string }>('select slug, name from public.topic_names()'),
      );
      return result.rows;
    },
    async record(feedId, result, model) {
      await service(() =>
        db.query('select public.record_tagging($1, $2)', [feedId, JSON.stringify({ ...result, model })]),
      );
    },
  };
}
