import type { PGlite } from '@electric-sql/pglite';
import type { FeedStore, KnownFeed } from '@better-rss/server/store.ts';
import { as } from './harness.ts';

type Outcome = { feed_id: string; inserted: number };
type Touched = { title: string; url: string; total: string };

export function pgliteStore(db: PGlite): FeedStore {
  const service = <T>(run: () => Promise<T>) => as(db, { role: 'service_role' }, run);
  return {
    async find(url) {
      const result = await service(() => db.query<KnownFeed>('select * from public.find_feed($1)', [url]));
      return result.rows[0] ?? null;
    },
    async save(feed, items, aliases) {
      const result = await service(() =>
        db.query<{ ingest_feed: Outcome }>('select public.ingest_feed($1, $2, $3) as ingest_feed', [
          JSON.stringify(feed),
          JSON.stringify(items),
          aliases,
        ]),
      );
      const outcome = result.rows[0]?.ingest_feed;
      if (!outcome) throw new Error('no outcome');
      return { feedId: outcome.feed_id, inserted: outcome.inserted };
    },
    async touch(feedId, status) {
      const result = await service(() =>
        db.query<Touched>('select * from public.touch_feed($1, $2)', [feedId, status]),
      );
      const row = result.rows[0];
      if (!row) throw new Error('feed not found');
      return { title: row.title, url: row.url, total: Number(row.total) };
    },
  };
}
