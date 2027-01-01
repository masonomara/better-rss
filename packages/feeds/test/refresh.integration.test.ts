import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import { type DueFeed, feedStore } from '@better-rss/feeds/feed-store.ts';
import { ingestUrl } from '@better-rss/feeds/ingest.ts';
import { refreshBatch, refreshFeed } from '@better-rss/feeds/refresh.ts';
import { FetchError } from '@better-rss/feeds/safe-fetch.ts';
import { GONE_AFTER_MS } from '@better-rss/feeds/schedule.ts';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDb, resetData, signedIn } from '../../../supabase/test/harness.ts';
import { pgliteRpc } from '../../../supabase/test/pglite-rpc.ts';
import { DUPE_GUID_RSS, fixtureFetcher, SAMPLE_RSS } from './support.ts';

const rss = 'application/rss+xml';
const FEED = 'https://blog.test/feed';
const t0 = new Date('2026-11-20T12:00:00Z');

let db: PGlite;

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
});

const store = () => feedStore(pgliteRpc(db));
const clock = (at: Date) => () => at;

async function seed(body = SAMPLE_RSS): Promise<DueFeed> {
  const outcome = await ingestUrl(FEED, {
    store: store(),
    fetcher: fixtureFetcher({ [FEED]: { body, type: rss } }),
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
    id: string;
    url: string;
    health: string;
    consecutive_errors: number;
    next_fetch_at: string;
    gone_since: string | null;
    last_error: string | null;
    last_status: number | null;
    etag: string | null;
    merged_into: string | null;
    starter: boolean;
  }>(
    'select id, url, health, consecutive_errors, next_fetch_at::text, gone_since::text, last_error, last_status, etag, merged_into, starter from public.feeds order by created_at',
  );
  return result.rows;
};

const addFollower = async (feedId: string, userId = '11111111-1111-1111-1111-111111111111') => {
  await db.exec(`insert into auth.users (id, is_anonymous) values ('${userId}', true) on conflict do nothing`);
  await db.exec(
    `insert into public.follows (user_id, feed_id) values ('${userId}', '${feedId}') on conflict do nothing`,
  );
};

describe('refreshFeed: content', () => {
  it('treats a 304 as unchanged and sends the stored validators', async () => {
    const outcome = await ingestUrl(FEED, {
      store: store(),
      fetcher: fixtureFetcher({ [FEED]: { body: SAMPLE_RSS, type: rss, etag: '"v1"' } }),
      now: clock(t0),
    });
    assert.strictEqual(outcome.result, 'discovered');
    const feed = await store().find(FEED);
    if (!feed) throw new Error('missing');
    const fetcher = fixtureFetcher({ [FEED]: { body: SAMPLE_RSS, type: rss, etag: '"v1"' } });
    const report = await refreshFeed(feed, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    assert.partialDeepStrictEqual(report, { outcome: 'unchanged', inserted: 0 });
    assert.ok(report.bytes >= 0);
    assert.deepStrictEqual(fetcher.validators[0], { etag: '"v1"', lastModified: null });
    assert.partialDeepStrictEqual((await row())[0], { last_status: 304, health: 'ok' });
  });

  it('skips parsing when the hash is unchanged', async () => {
    const feed = await seed();
    const fetcher = fixtureFetcher({ [FEED]: { body: SAMPLE_RSS, type: rss } });
    const report = await refreshFeed(feed, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    assert.strictEqual(report.outcome, 'unchanged');
  });

  it('saves new content into the claimed feed id and keeps the stored image', async () => {
    const feed = await seed();
    await db.exec(`update public.feeds set image_url = 'https://blog.test/logo.png', content_hash = 'stale'`);
    const stale = { ...feed, content_hash: 'stale' };
    const fetcher = fixtureFetcher({ [FEED]: { body: DUPE_GUID_RSS, type: rss } });
    const report = await refreshFeed(stale, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    assert.strictEqual(report.outcome, 'fetched');
    assert.ok(report.inserted > 0);
    const rows = await row();
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0]?.id, feed.id);
    const image = await db.query<{ image_url: string }>('select image_url from public.feeds');
    assert.strictEqual(image.rows[0]?.image_url, 'https://blog.test/logo.png');
    const ready = await db.query<{ reader_ready: boolean }>('select reader_ready from public.items limit 1');
    assert.strictEqual(typeof ready.rows[0]?.reader_ready, 'boolean');
  });

  it('fails a feed URL that now serves HTML with not_a_feed', async () => {
    const feed = await seed();
    const fetcher = fixtureFetcher({ [FEED]: { body: '<html></html>', type: 'text/html' } });
    const report = await refreshFeed(feed, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    assert.strictEqual(report.outcome, 'failed');
    assert.partialDeepStrictEqual((await row())[0], { last_error: 'not_a_feed', consecutive_errors: 1 });
  });

  it('lets a store error after the save propagate instead of counting it as a fetch failure', async () => {
    const feed = await seed();
    const real = store();
    const records: string[] = [];
    const failing = {
      ...real,
      record: async (feedId: string, update: Parameters<typeof real.record>[1]) => {
        records.push(update.health);
        if (records.length === 1) throw new Error('record failed');
        return real.record(feedId, update);
      },
    };
    const fetcher = fixtureFetcher({ [FEED]: { body: DUPE_GUID_RSS, type: rss } });
    await assert.rejects(
      refreshFeed({ ...feed, content_hash: 'stale' }, { store: failing, fetcher, now: clock(t0), random: () => 0.5 }),
      /record failed/,
    );
    assert.strictEqual(records.length, 1);
    assert.partialDeepStrictEqual((await row())[0], { consecutive_errors: 0, last_error: null });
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
    assert.partialDeepStrictEqual((await row())[0], { health: 'failing', consecutive_errors: 3 });
    const fetcher = fixtureFetcher({ [FEED]: { body: SAMPLE_RSS, type: rss } });
    await refreshFeed(feed, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    assert.partialDeepStrictEqual((await row())[0], { health: 'ok', consecutive_errors: 0 });
  });

  it('turns gone after 404 for more than seven days', async () => {
    const feed = await seed();
    const notFound = fixtureFetcher({ [FEED]: { error: new FetchError('http', 'HTTP 404', 404) } });
    await refreshFeed(feed, { store: store(), fetcher: notFound, now: clock(t0), random: () => 0.5 });
    assert.notStrictEqual((await row())[0]?.gone_since, null);
    const later = new Date(t0.getTime() + GONE_AFTER_MS + 60_000);
    const sinceFeed = { ...feed, consecutive_errors: 1, gone_since: t0.toISOString() };
    await refreshFeed(sinceFeed, { store: store(), fetcher: notFound, now: clock(later), random: () => 0.5 });
    assert.strictEqual((await row())[0]?.health, 'gone');
  });

  it('honors Retry-After on a 429 without counting an error', async () => {
    const feed = await seed();
    const fetcher = fixtureFetcher({ [FEED]: { error: new FetchError('http', 'HTTP 429', 429, '7200') } });
    const report = await refreshFeed(feed, { store: store(), fetcher, now: clock(t0), random: () => 0.5 });
    assert.strictEqual(report.outcome, 'throttled');
    assert.strictEqual((await row())[0]?.consecutive_errors, 0);
    const next = await db.query<{ at: number }>(
      'select extract(epoch from next_fetch_at)::float8 as at from public.feeds',
    );
    assert.strictEqual((next.rows[0]?.at ?? 0) * 1000, t0.getTime() + 7200_000);
  });

  it('propagates a store failure instead of recording it as the publisher failing', async () => {
    const feed = await seed();
    const broken = {
      ...store(),
      record: async () => {
        throw new Error('db down');
      },
    };
    const fetcher = fixtureFetcher({ [FEED]: { body: SAMPLE_RSS, type: rss } });
    await assert.rejects(refreshFeed(feed, { store: broken, fetcher, now: clock(t0), random: () => 0.5 }), /db down/);
  });
});

describe('refreshFeed: moves', () => {
  const NEW = 'https://new.test/feed';
  const moved = (body = SAMPLE_RSS) => fixtureFetcher({ [FEED]: { body, type: rss, canonical: NEW } });

  it('renames the feed after three sightings of the same permanent redirect', async () => {
    let feed = await seed();
    for (let i = 0; i < 3; i++) {
      await refreshFeed(feed, { store: store(), fetcher: moved(), now: clock(t0), random: () => 0.5 });
      const refreshed = await db.query<{ redirect_hits: number; redirect_url: string | null }>(
        'select redirect_hits, redirect_url from public.feeds',
      );
      feed = {
        ...feed,
        redirect_hits: refreshed.rows[0]?.redirect_hits ?? 0,
        redirect_url: refreshed.rows[0]?.redirect_url ?? null,
      };
    }
    const rows = await row();
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0]?.url, NEW);
    const old = await store().find(FEED);
    assert.strictEqual(old?.id, feed.id);
  });

  it('merges into an existing feed: follows move, starter carries over, saves survive', async () => {
    const feed = await seed();
    await db.exec(`update public.feeds set starter = true`);
    const target = await ingestUrl(NEW, {
      store: store(),
      fetcher: fixtureFetcher({ [NEW]: { body: DUPE_GUID_RSS, type: rss } }),
      now: clock(t0),
    });
    if (target.result !== 'discovered') throw new Error(target.result);
    await addFollower(feed.id);
    await db.exec(
      `insert into public.bookmarks (user_id, item_id) select '11111111-1111-1111-1111-111111111111', id from public.items where feed_id = '${feed.id}' limit 1`,
    );

    const hits = { ...feed, redirect_url: NEW, redirect_hits: 2 };
    await refreshFeed(hits, { store: store(), fetcher: moved(), now: clock(t0), random: () => 0.5 });

    const rows = await row();
    const old = rows.find((r) => r.id === feed.id);
    const next = rows.find((r) => r.id === target.feedId);
    assert.strictEqual(old?.merged_into, target.feedId);
    assert.strictEqual(old?.starter, false);
    assert.strictEqual(next?.starter, true);
    const follows = await db.query<{ feed_id: string }>('select feed_id from public.follows');
    assert.deepStrictEqual(follows.rows, [{ feed_id: target.feedId }]);
    assert.strictEqual((await store().find(FEED))?.id, target.feedId);
    const saved = await as(db, signedIn('11111111-1111-1111-1111-111111111111'), () =>
      db.query("select * from public.get_saved('bookmarks')"),
    );
    assert.strictEqual(saved.rows.length, 1);
  });

  it('suppresses public feed redirects to private-looking URLs', async () => {
    const feed = await seed();
    const secret = 'https://new.test/feed?token=supersecret';
    const fetcher = fixtureFetcher({ [FEED]: { body: SAMPLE_RSS, type: rss, canonical: secret } });
    await refreshFeed(
      { ...feed, redirect_hits: 2, redirect_url: null },
      { store: store(), fetcher, now: clock(t0), random: () => 0.5 },
    );
    const rows = await db.query<{ url: string; redirect_url: string | null; redirect_hits: number }>(
      'select url, redirect_url, redirect_hits from public.feeds where id = $1',
      [feed.id],
    );
    assert.deepStrictEqual(rows.rows, [{ url: FEED, redirect_url: null, redirect_hits: 0 }]);
  });

  it('moves a private feed without creating public aliases', async () => {
    await db.exec(`insert into auth.users (id, is_anonymous) values ('11111111-1111-1111-1111-111111111111', false)`);
    const privateUrl = 'https://secret.test/feed?token=old';
    const nextPrivateUrl = 'https://secret.test/feed?token=new';
    const outcome = await ingestUrl(privateUrl, {
      store: store(),
      fetcher: fixtureFetcher({ [privateUrl]: { body: SAMPLE_RSS, type: rss } }),
      now: clock(t0),
      userId: '11111111-1111-1111-1111-111111111111',
    });
    if (outcome.result !== 'discovered') throw new Error(outcome.result);
    const feed = await store().find(privateUrl, '11111111-1111-1111-1111-111111111111');
    if (!feed) throw new Error('missing private feed');
    await refreshFeed(
      { ...feed, redirect_url: nextPrivateUrl, redirect_hits: 2 },
      {
        store: store(),
        fetcher: fixtureFetcher({ [privateUrl]: { body: SAMPLE_RSS, type: rss, canonical: nextPrivateUrl } }),
        now: clock(t0),
        random: () => 0.5,
      },
    );
    const rows = await db.query<{ url: string }>('select url from public.feeds where id = $1', [feed.id]);
    assert.deepStrictEqual(rows.rows, [{ url: nextPrivateUrl }]);
    assert.strictEqual((await db.query('select 1 from public.feed_aliases')).rows.length, 0);
  });
});

describe('refreshBatch against the database', () => {
  it('claims only due feeds, reads followers as a number and refreshes them', async () => {
    await seed();
    await db.exec(`update public.feeds set starter = true, next_fetch_at = now() - interval '1 minute'`);
    const claimed = await store().claim(10);
    assert.strictEqual(claimed.length, 1);
    assert.strictEqual(typeof claimed[0]?.followers, 'number');

    await db.exec(`update public.feeds set next_fetch_at = now() - interval '1 minute'`);
    const fetcher = fixtureFetcher({ [FEED]: { body: SAMPLE_RSS, type: rss } });
    const result = await refreshBatch({ store: store(), limit: 10, fetcher, now: clock(t0), random: () => 0.5 });
    assert.strictEqual(result.claimed, 1);
    assert.deepStrictEqual(result.errors, []);
    assert.deepStrictEqual(
      result.reports.map((report) => report.outcome),
      ['unchanged'],
    );
  });
});
