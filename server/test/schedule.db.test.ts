import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { NEW_FEED, nextUpdate } from '../src/schedule.ts';
import { type Actor, as, createDb, resetData } from './harness.ts';

const A = '11111111-1111-1111-1111-111111111111';
const feedId = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const user: Actor = { role: 'authenticated', claims: { sub: A, is_anonymous: true } };
const service: Actor = { role: 'service_role' };

let db: PGlite;

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into auth.users (id, is_anonymous) values ('${A}', true);
    insert into public.feeds (id, url, title, starter, next_fetch_at) values
      ('${feedId(1)}', 'https://one.test/feed', 'One', true, now() - interval '1 minute'),
      ('${feedId(2)}', 'https://two.test/feed', 'Two', false, now() - interval '1 minute'),
      ('${feedId(3)}', 'https://three.test/feed', 'Three', false, now() - interval '1 minute'),
      ('${feedId(4)}', 'https://four.test/feed', 'Four', true, now() + interval '1 hour'),
      ('${feedId(5)}', 'https://five.test/feed', 'Five', true, now() - interval '1 minute');
    insert into public.follows (user_id, feed_id) values ('${A}', '${feedId(2)}');
  `);
  await db.exec(`update public.feeds set merged_into = '${feedId(1)}' where id = '${feedId(5)}'`);
});

const claim = (limit = 10, lease = 300) =>
  as(db, service, () =>
    db.query<{ id: string; followers: string }>('select id, followers from public.claim_due_feeds($1, $2)', [
      limit,
      lease,
    ]),
  );

describe('claim_due_feeds', () => {
  it('returns only due, unmerged feeds that are followed or starter', async () => {
    const ids = (await claim()).rows.map((row) => row.id).sort();
    assert.deepStrictEqual(ids, [feedId(1), feedId(2)]);
  });

  it('reports follower counts', async () => {
    const rows = (await claim()).rows;
    assert.strictEqual(Number(rows.find((row) => row.id === feedId(2))?.followers), 1);
    assert.strictEqual(Number(rows.find((row) => row.id === feedId(1))?.followers), 0);
  });

  it('leases a claimed feed so it is not returned twice', async () => {
    assert.strictEqual((await claim()).rows.length, 2);
    assert.strictEqual((await claim()).rows.length, 0);
    const next = await db.query<{ seconds: number }>(
      `select extract(epoch from next_fetch_at - now())::int as seconds from public.feeds where id = '${feedId(1)}'`,
    );
    assert.ok((next.rows[0]?.seconds ?? 0) > 280);
    assert.ok((next.rows[0]?.seconds ?? Infinity) <= 300);
  });

  it('honors the limit and takes the most overdue first', async () => {
    await db.exec(`update public.feeds set next_fetch_at = now() - interval '1 hour' where id = '${feedId(2)}'`);
    const rows = (await claim(1)).rows;
    assert.deepStrictEqual(
      rows.map((row) => row.id),
      [feedId(2)],
    );
  });

  it('starts claiming a feed as soon as someone follows it', async () => {
    await db.exec(`insert into public.follows (user_id, feed_id) values ('${A}', '${feedId(3)}')`);
    assert.ok((await claim()).rows.map((row) => row.id).includes(feedId(3)));
  });
});

describe('record_fetch', () => {
  it('round-trips a FeedUpdate from core', async () => {
    const update = nextUpdate(
      NEW_FEED,
      { kind: 'failed', status: 404, reason: 'http', ms: 120 },
      { now: new Date('2026-11-20T12:00:00Z'), random: 0.5, followers: 3 },
    );
    await as(db, service, () => db.query('select public.record_fetch($1, $2)', [feedId(1), JSON.stringify(update)]));
    const row = await db.query<{
      health: string;
      consecutive_errors: number;
      last_status: number;
      last_error: string;
      gone_since: string | null;
      success_at: string | null;
      fetch_ms_avg: number;
    }>(
      `select health, consecutive_errors, last_status, last_error, gone_since::text, last_success_at::text as success_at, fetch_ms_avg from public.feeds where id = '${feedId(1)}'`,
    );
    assert.partialDeepStrictEqual(row.rows[0], {
      health: 'ok',
      consecutive_errors: 1,
      last_status: 404,
      last_error: 'http',
      fetch_ms_avg: 120,
    });
    assert.notStrictEqual(row.rows[0]?.gone_since, null);
    assert.strictEqual(row.rows[0]?.success_at, null);
  });

  it('sets last_success_at only on success', async () => {
    const ok = nextUpdate(
      NEW_FEED,
      { kind: 'unchanged', status: 304, ms: 10, movedTo: null },
      { now: new Date(), random: 0.5, followers: 3 },
    );
    await as(db, service, () => db.query('select public.record_fetch($1, $2)', [feedId(1), JSON.stringify(ok)]));
    const row = await db.query<{ success: boolean }>(
      `select last_success_at is not null as success from public.feeds where id = '${feedId(1)}'`,
    );
    assert.strictEqual(row.rows[0]?.success, true);
  });
});

describe('request_refresh', () => {
  const setOld = (id: number) =>
    db.exec(
      `update public.feeds set next_fetch_at = now() + interval '5 hours', last_fetched_at = now() - interval '1 hour' where id = '${feedId(id)}'`,
    );
  const refresh = (actor: Actor) =>
    as(db, actor, () => db.query<{ n: number }>('select public.request_refresh() as n'));

  it('pulls the caller’s followed feeds forward', async () => {
    await setOld(2);
    assert.strictEqual((await refresh(user)).rows[0]?.n, 1);
    const row = await db.query<{ due: boolean }>(
      `select next_fetch_at <= now() as due from public.feeds where id = '${feedId(2)}'`,
    );
    assert.strictEqual(row.rows[0]?.due, true);
  });

  it('allows one request per user every five minutes', async () => {
    await setOld(2);
    assert.strictEqual((await refresh(user)).rows[0]?.n, 1);
    await setOld(2);
    assert.strictEqual((await refresh(user)).rows[0]?.n, 0);
    await db.exec(`update private.refresh_requests set requested_at = now() - interval '6 minutes'`);
    assert.strictEqual((await refresh(user)).rows[0]?.n, 1);
  });

  it('skips feeds fetched in the last ten minutes', async () => {
    await db.exec(
      `update public.feeds set next_fetch_at = now() + interval '5 hours', last_fetched_at = now() - interval '2 minutes' where id = '${feedId(2)}'`,
    );
    assert.strictEqual((await refresh(user)).rows[0]?.n, 0);
  });

  it('does not touch feeds the caller does not follow', async () => {
    await setOld(3);
    assert.strictEqual((await refresh(user)).rows[0]?.n, 0);
  });
});

describe('move_feed_url merge', () => {
  const TAG = 'a0000000-0000-0000-0000-00000000000a';

  it('carries a follower’s feed tags onto the feed it merges into', async () => {
    await db.exec(`
      insert into public.follows (user_id, feed_id) values ('${A}', '${feedId(3)}');
      insert into public.tags (id, user_id, name) values ('${TAG}', '${A}', 'News');
      insert into public.feed_tags (user_id, feed_id, tag_id) values ('${A}', '${feedId(2)}', '${TAG}');
    `);
    await as(db, service, () =>
      db.query('select public.move_feed_url($1, $2)', [feedId(2), 'https://three.test/feed']),
    );
    const tags = await db.query<{ feed_id: string }>('select feed_id from public.feed_tags');
    assert.deepStrictEqual(tags.rows, [{ feed_id: feedId(3) }]);
    const follows = await db.query<{ feed_id: string }>('select feed_id from public.follows order by feed_id');
    assert.deepStrictEqual(follows.rows, [{ feed_id: feedId(3) }]);
  });

  it('keeps a feed’s tags in place when it only changes address', async () => {
    await db.exec(`
      insert into public.tags (id, user_id, name) values ('${TAG}', '${A}', 'News');
      insert into public.feed_tags (user_id, feed_id, tag_id) values ('${A}', '${feedId(2)}', '${TAG}');
    `);
    await as(db, service, () =>
      db.query('select public.move_feed_url($1, $2)', [feedId(2), 'https://new-home.test/feed']),
    );
    const tags = await db.query<{ feed_id: string }>('select feed_id from public.feed_tags');
    assert.deepStrictEqual(tags.rows, [{ feed_id: feedId(2) }]);
  });
});
