import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GONE_AFTER_MS } from '@better-rss/core/schedule.ts';
import { ingestUrl } from '@better-rss/server/ingest.ts';
import { refreshFeed } from '@better-rss/server/refresh.ts';
import { FetchError } from '@better-rss/server/safe-fetch.ts';
import type { DueFeed } from '@better-rss/server/store.ts';
import { as, createDb, resetData } from './db/harness.ts';
import { pgliteStore } from './db/pglite-store.ts';
import { fixture, fixtureFetcher } from './support.ts';

const rss = 'application/rss+xml';
const FEED = 'https://blog.test/feed';
const t0 = new Date('2026-11-20T12:00:00Z');

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
});

const store = () => pgliteStore(db);
const clock = (at: Date) => () => at;

async function seed(body = 'cases/nyt-pipes.xml'): Promise<DueFeed> {
  const outcome = await ingestUrl(FEED, {
    store: store(),
    fetcher: fixtureFetcher({ [FEED]: { body: fixture(body), type: rss } }),
    now: clock(t0),
  });
  if (outcome.result !== 'discovered') throw new Error(outcome.result);
  await db.exec(`update public.feeds set last_fetched_at = null`);
  const feed = await store().find(FEED);
  if (!feed) throw new Error('not stored');
  return feed;
}

const row = async () => {
  const result = await db.query<{
    id: string; url: string; health: string; consecutive_errors: number; next_fetch_at: string;
    gone_since: string | null; last_error: string | null; last_status: number | null; etag: string | null;
    merged_into: string | null; starter: boolean;
  }>('select id, url, health, consecutive_errors, next_fetch_at::text, gone_since::text, last_error, last_status, etag, merged_into, starter from public.feeds order by created_at');
  return result.rows;
};

const addFollower = async (feedId: string, userId = '11111111-1111-1111-1111-111111111111') => {
  await db.exec(`insert into auth.users (id, is_anonymous) values ('${userId}', true) on conflict do nothing`);
  await db.exec(`insert into public.follows (user_id, feed_id) values ('${userId}', '${feedId}') on conflict do nothing`);
};

describe('refreshFeed: content', () => {
  it('treats a 304 as unchanged and sends the stored validators', async () => {
    const outcome = await ingestUrl(FEED, {
      store: store(),
      fetcher: fixtureFetcher({ [FEED]: { body: fixture('cases/nyt-pipes.xml'), type: rss, etag: '"v1"' } }),
      now: clock(t0),
    });
    expect(outcome.result).toBe('discovered');
    const feed = await store().find(FEED);
    if (!feed) throw new Error('missing');
    const fetcher = fixtureFetcher({ [FEED]: { body: fixture('cases/nyt-pipes.xml'), type: rss, etag: '"v1"' } });
    const report = await refreshFeed(feed, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    expect(report).toMatchObject({ outcome: 'unchanged', inserted: 0 });
    expect(report.bytes).toBeGreaterThanOrEqual(0);
    expect(fetcher.validators[0]).toEqual({ etag: '"v1"', lastModified: null });
    expect((await row())[0]).toMatchObject({ last_status: 304, health: 'ok' });
  });

  it('skips parsing when the hash is unchanged', async () => {
    const feed = await seed();
    const fetcher = fixtureFetcher({ [FEED]: { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    const report = await refreshFeed(feed, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    expect(report.outcome).toBe('unchanged');
  });

  it('saves new content into the claimed feed id and keeps the stored image', async () => {
    const feed = await seed();
    await db.exec(`update public.feeds set image_url = 'https://blog.test/logo.png', content_hash = 'stale'`);
    const stale = { ...feed, content_hash: 'stale' };
    const fetcher = fixtureFetcher({ [FEED]: { body: fixture('cases/duplicate-guids.xml'), type: rss } });
    const report = await refreshFeed(stale, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    expect(report.outcome).toBe('fetched');
    expect(report.inserted).toBeGreaterThan(0);
    const rows = await row();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(feed.id);
    const image = await db.query<{ image_url: string }>('select image_url from public.feeds');
    expect(image.rows[0]?.image_url).toBe('https://blog.test/logo.png');
    const ready = await db.query<{ reader_ready: boolean }>('select reader_ready from public.items limit 1');
    expect(typeof ready.rows[0]?.reader_ready).toBe('boolean');
  });

  it('fails a feed URL that now serves HTML with not_a_feed', async () => {
    const feed = await seed();
    const fetcher = fixtureFetcher({ [FEED]: { body: fixture('pages/no-feed.html'), type: 'text/html' } });
    const report = await refreshFeed(feed, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    expect(report.outcome).toBe('failed');
    expect((await row())[0]).toMatchObject({ last_error: 'not_a_feed', consecutive_errors: 1 });
  });
});

describe('refreshFeed: health and politeness', () => {
  const failing = () => fixtureFetcher({ [FEED]: { error: new FetchError('http', 'HTTP 500', 500) } });

  it('turns failing after three consecutive errors, and a success clears them', async () => {
    let feed = await seed();
    for (let i = 0; i < 3; i++) {
      await refreshFeed(feed, { store: store(), fetcher: failing(), now: clock(t0), random: () => 0.5 });
      feed = { ...feed, consecutive_errors: i + 1 };
    }
    expect((await row())[0]).toMatchObject({ health: 'failing', consecutive_errors: 3 });
    const fetcher = fixtureFetcher({ [FEED]: { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    await refreshFeed(feed, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    expect((await row())[0]).toMatchObject({ health: 'ok', consecutive_errors: 0 });
  });

  it('turns gone after 404 for more than seven days', async () => {
    const feed = await seed();
    const notFound = fixtureFetcher({ [FEED]: { error: new FetchError('http', 'HTTP 404', 404) } });
    await refreshFeed(feed, { store: store(), fetcher: notFound, now: clock(t0), random: () => 0.5 });
    expect((await row())[0]?.gone_since).not.toBeNull();
    const later = new Date(t0.getTime() + GONE_AFTER_MS + 60_000);
    const sinceFeed = { ...feed, consecutive_errors: 1, gone_since: t0.toISOString() };
    await refreshFeed(sinceFeed, { store: store(), fetcher: notFound, now: clock(later), random: () => 0.5 });
    expect((await row())[0]?.health).toBe('gone');
  });

  it('honors Retry-After on a 429 without counting an error', async () => {
    const feed = await seed();
    const fetcher = fixtureFetcher({ [FEED]: { error: new FetchError('http', 'HTTP 429', 429, '7200') } });
    const report = await refreshFeed(feed, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    expect(report.outcome).toBe('throttled');
    expect((await row())[0]?.consecutive_errors).toBe(0);
    const next = await db.query<{ at: number }>('select extract(epoch from next_fetch_at)::float8 as at from public.feeds');
    expect((next.rows[0]?.at ?? 0) * 1000).toBe(t0.getTime() + 7200_000);
  });

  it('propagates a store failure instead of recording it as the publisher failing', async () => {
    const feed = await seed();
    const broken = { ...store(), record: async () => { throw new Error('db down'); } };
    const fetcher = fixtureFetcher({ [FEED]: { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    await expect(refreshFeed(feed, { store: broken, fetcher, now: clock(t0), random: () => 0.5 })).rejects.toThrow('db down');
  });
});

describe('refreshFeed: moves', () => {
  const NEW = 'https://new.test/feed';
  const moved = (body = 'cases/nyt-pipes.xml') =>
    fixtureFetcher({ [FEED]: { body: fixture(body), type: rss, canonical: NEW } });

  it('renames the feed after three sightings of the same permanent redirect', async () => {
    let feed = await seed();
    for (let i = 0; i < 3; i++) {
      await refreshFeed(feed, { store: store(), fetcher: moved(), now: clock(t0), random: () => 0.5 });
      const refreshed = await db.query<{ redirect_hits: number; redirect_url: string | null }>('select redirect_hits, redirect_url from public.feeds');
      feed = { ...feed, redirect_hits: refreshed.rows[0]?.redirect_hits ?? 0, redirect_url: refreshed.rows[0]?.redirect_url ?? null };
    }
    const rows = await row();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.url).toBe(NEW);
    const old = await store().find(FEED);
    expect(old?.id).toBe(feed.id);
  });

  it('merges into an existing feed: follows move, starter carries over, saves survive', async () => {
    const feed = await seed();
    await db.exec(`update public.feeds set starter = true`);
    const target = await ingestUrl(NEW, {
      store: store(),
      fetcher: fixtureFetcher({ [NEW]: { body: fixture('cases/duplicate-guids.xml'), type: rss } }),
      now: clock(t0),
    });
    if (target.result !== 'discovered') throw new Error(target.result);
    await addFollower(feed.id);
    await db.exec(`insert into public.bookmarks (user_id, item_id) select '11111111-1111-1111-1111-111111111111', id from public.items where feed_id = '${feed.id}' limit 1`);

    const hits = { ...feed, redirect_url: NEW, redirect_hits: 2 };
    await refreshFeed(hits, { store: store(), fetcher: moved(), now: clock(t0), random: () => 0.5 });

    const rows = await row();
    const old = rows.find((r) => r.id === feed.id);
    const next = rows.find((r) => r.id === target.feedId);
    expect(old?.merged_into).toBe(target.feedId);
    expect(old?.starter).toBe(false);
    expect(next?.starter).toBe(true);
    const follows = await db.query<{ feed_id: string }>('select feed_id from public.follows');
    expect(follows.rows).toEqual([{ feed_id: target.feedId }]);
    expect((await store().find(FEED))?.id).toBe(target.feedId);
    const saved = await as(db, { role: 'authenticated', claims: { sub: '11111111-1111-1111-1111-111111111111', is_anonymous: true } }, () =>
      db.query('select * from public.get_saved(\'bookmarks\')'),
    );
    expect(saved.rows).toHaveLength(1);
  });
});
