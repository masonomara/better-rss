import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { NEW_FEED, nextUpdate } from '../../packages/feeds/src/schedule.ts';
import { type Actor, createDb, feedId, maker, resetData, signedIn, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const A = userId(1);
const user = signedIn(A);

const db = await createDb();
const make = maker(db);
const rpc = pgliteRpc(db);

beforeEach(async () => {
  await resetData(db);
  await make.user({ id: A });
  const due = new Date(Date.now() - 60_000).toISOString();
  const later = new Date(Date.now() + 3_600_000).toISOString();
  await make.feed({ id: feedId(1), title: 'One', starter: true, next_fetch_at: due });
  await make.feed({ id: feedId(2), title: 'Two', next_fetch_at: due });
  await make.feed({ id: feedId(3), title: 'Three', next_fetch_at: due });
  await make.feed({ id: feedId(4), title: 'Four', starter: true, next_fetch_at: later });
  await make.feed({ id: feedId(5), title: 'Five', starter: true, next_fetch_at: due, merged_into: feedId(1) });
  await make.follow(A, feedId(2));
});

const claim = (limit = 10, lease = 300) => rpc('claim_due_feeds', { p_limit: limit, p_lease_seconds: lease });

describe('claim_due_feeds', () => {
  it('returns only due, unmerged feeds that are followed or starter', async () => {
    const ids = (await claim()).map((row) => row.id).sort();
    assert.deepStrictEqual(ids, [feedId(1), feedId(2)]);
  });

  it('reports follower counts', async () => {
    const rows = await claim();
    assert.strictEqual(rows.find((row) => row.id === feedId(2))?.followers, 1);
    assert.strictEqual(rows.find((row) => row.id === feedId(1))?.followers, 0);
  });

  it('leases a claimed feed so it is not returned twice', async () => {
    assert.strictEqual((await claim()).length, 2);
    assert.strictEqual((await claim()).length, 0);
    const next = await db.query<{ seconds: number }>(
      `select extract(epoch from next_fetch_at - now())::int as seconds from public.feeds where id = '${feedId(1)}'`,
    );
    assert.ok((next.rows[0]?.seconds ?? 0) > 280);
    assert.ok((next.rows[0]?.seconds ?? Infinity) <= 300);
  });

  it('honors the limit and takes the most overdue first', async () => {
    await db.exec(`update public.feeds set next_fetch_at = now() - interval '1 hour' where id = '${feedId(2)}'`);
    const rows = await claim(1);
    assert.deepStrictEqual(
      rows.map((row) => row.id),
      [feedId(2)],
    );
  });

  it('starts claiming a feed as soon as someone follows it', async () => {
    await make.follow(A, feedId(3));
    assert.ok((await claim()).map((row) => row.id).includes(feedId(3)));
  });
});

describe('record_fetch', () => {
  it('round-trips a FeedUpdate from core', async () => {
    const update = nextUpdate(
      NEW_FEED,
      { kind: 'failed', status: 404, reason: 'http', ms: 120 },
      { now: new Date('2026-11-20T12:00:00Z'), random: 0.5, followers: 3 },
    );
    await rpc('record_fetch', { p_feed_id: feedId(1), p_update: update });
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
    await rpc('record_fetch', { p_feed_id: feedId(1), p_update: ok });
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
  const refresh = (actor: Actor) => pgliteRpc(db, actor)('request_refresh');

  it('pulls the caller’s followed feeds forward', async () => {
    await setOld(2);
    assert.strictEqual(await refresh(user), 1);
    const row = await db.query<{ due: boolean }>(
      `select next_fetch_at <= now() as due from public.feeds where id = '${feedId(2)}'`,
    );
    assert.strictEqual(row.rows[0]?.due, true);
  });

  it('allows one request per user every five minutes', async () => {
    await setOld(2);
    assert.strictEqual(await refresh(user), 1);
    await setOld(2);
    assert.strictEqual(await refresh(user), 0);
    await db.exec(`update private.refresh_requests set requested_at = now() - interval '6 minutes'`);
    assert.strictEqual(await refresh(user), 1);
  });

  it('skips feeds fetched in the last ten minutes', async () => {
    await db.exec(
      `update public.feeds set next_fetch_at = now() + interval '5 hours', last_fetched_at = now() - interval '2 minutes' where id = '${feedId(2)}'`,
    );
    assert.strictEqual(await refresh(user), 0);
  });

  it('does not touch feeds the caller does not follow', async () => {
    await setOld(3);
    assert.strictEqual(await refresh(user), 0);
  });
});
