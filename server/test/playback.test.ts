import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, rejection, resetData } from './harness.ts';

const ALICE = '11111111-1111-1111-1111-111111111111';
const BOB = '22222222-2222-2222-2222-222222222222';
const PUBLIC_FEED = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const BOB_FEED = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const alice: Actor = { role: 'authenticated', claims: { sub: ALICE, is_anonymous: true } };
const bob: Actor = { role: 'authenticated', claims: { sub: BOB, is_anonymous: false } };

let db: PGlite;

const setPlayback = (actor: Actor, itemId: number, position: number, at: string) =>
  as(db, actor, () => db.query('select public.set_playback($1, $2, $3)', [itemId, position, at]));

const positionOf = async (user: string, itemId = 1) =>
  (
    await db.query<{ position_s: number }>(
      'select position_s from public.playback_state where user_id = $1 and item_id = $2',
      [user, itemId],
    )
  ).rows[0]?.position_s;

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into auth.users (id, is_anonymous) values ('${ALICE}', true), ('${BOB}', false);
    insert into public.feeds (id, url, title, kind) values ('${PUBLIC_FEED}', 'https://pod.test/feed', 'Pod', 'podcast');
    insert into public.feeds (id, url, title, kind, owner_id) values ('${BOB_FEED}', 'https://private.test/feed', 'Mine', 'podcast', '${BOB}');
    insert into public.items (id, feed_id, item_key, first_seen_at, sort_at) overriding system value values
      (1, '${PUBLIC_FEED}', 'ep1', now(), now()),
      (2, '${BOB_FEED}', 'ep2', now(), now());
  `);
});

describe('set_playback', () => {
  it('moves a position backward when p_at is newer', async () => {
    await setPlayback(alice, 1, 600, '2026-11-20T10:00:00Z');
    await setPlayback(alice, 1, 120, '2026-11-20T10:01:00Z');
    assert.strictEqual(await positionOf(ALICE), 120);
  });

  it('ignores an older p_at', async () => {
    await setPlayback(alice, 1, 600, '2026-11-20T10:00:00Z');
    await setPlayback(alice, 1, 30, '2026-11-20T09:00:00Z');
    await setPlayback(alice, 1, 31, '2026-11-20T10:00:00Z');
    assert.strictEqual(await positionOf(ALICE), 600);
  });

  it('clamps a negative position to 0', async () => {
    await setPlayback(alice, 1, -5, '2026-11-20T10:00:00Z');
    assert.strictEqual(await positionOf(ALICE), 0);
  });

  it('rejects a far-future p_at', async () => {
    const result = await rejection(setPlayback(alice, 1, 10, new Date(Date.now() + 60 * 60 * 1000).toISOString()));
    assert.strictEqual(result.code, '23514');
  });

  it('refuses a position on another user’s private item', async () => {
    assert.strictEqual((await rejection(setPlayback(alice, 2, 10, '2026-11-20T10:00:00Z'))).code, '42501');
    await setPlayback(bob, 2, 10, '2026-11-20T10:00:00Z');
    assert.strictEqual(await positionOf(BOB, 2), 10);
  });

  it('isolates users and closes out anon', async () => {
    await setPlayback(alice, 1, 100, '2026-11-20T10:00:00Z');
    await setPlayback(bob, 1, 200, '2026-11-20T10:00:00Z');
    const seen = await as(db, alice, () =>
      db.query<{ user_id: string; position_s: number }>('select user_id, position_s from public.playback_state'),
    );
    assert.deepStrictEqual(seen.rows, [{ user_id: ALICE, position_s: 100 }]);
    const forged = await rejection(
      as(db, alice, () =>
        db.query(`insert into public.playback_state (user_id, item_id, position_s) values ('${BOB}', 1, 5)`),
      ),
    );
    assert.strictEqual(forged.code, '42501');
    assert.strictEqual(await positionOf(BOB), 200);

    assert.strictEqual(
      (await rejection(as(db, { role: 'anon' }, () => db.query('select * from public.playback_state')))).code,
      '42501',
    );
    assert.strictEqual((await rejection(setPlayback({ role: 'anon' }, 1, 5, '2026-11-20T10:00:00Z'))).code, '42501');
  });

  it('cascades on user and item deletion', async () => {
    await setPlayback(alice, 1, 100, '2026-11-20T10:00:00Z');
    await setPlayback(bob, 1, 200, '2026-11-20T10:00:00Z');
    await setPlayback(bob, 2, 300, '2026-11-20T10:00:00Z');
    await db.exec(`delete from auth.users where id = '${ALICE}'`);
    assert.strictEqual(await positionOf(ALICE), undefined);
    await db.exec(`delete from public.items where id = 2`);
    const left = await db.query<{ item_id: number }>('select item_id::int from public.playback_state');
    assert.deepStrictEqual(left.rows, [{ item_id: 1 }]);
  });
});
