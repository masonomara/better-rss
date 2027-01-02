import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { type Actor, as, createDb, feedId, maker, rejection, resetData, signedIn, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const ALICE = userId(1);
const BOB = userId(2);
const PUBLIC_FEED = feedId(1);
const BOB_FEED = feedId(2);

const alice = signedIn(ALICE);
const bob = signedIn(BOB, false);

const db = await createDb();
const make = maker(db);

// A public episode, and one on Bob's private feed.
let EP1 = 0;
let EP2 = 0;

const setPlayback = (actor: Actor, itemId: number, position: number, at: string) =>
  pgliteRpc(db, actor)('set_playback', { p_item_id: itemId, p_position_s: position, p_at: at });

const positionOf = async (user: string, itemId = EP1) =>
  (
    await db.query<{ position_s: number }>(
      'select position_s from public.playback_state where user_id = $1 and item_id = $2',
      [user, itemId],
    )
  ).rows[0]?.position_s;

beforeEach(async () => {
  await resetData(db);
  await make.user({ id: ALICE });
  await make.user({ id: BOB, is_anonymous: false });
  await make.feed({ id: PUBLIC_FEED, title: 'Pod', kind: 'podcast' });
  await make.feed({ id: BOB_FEED, title: 'Mine', kind: 'podcast', owner_id: BOB });
  EP1 = await make.item({ feed_id: PUBLIC_FEED, item_key: 'ep1' });
  EP2 = await make.item({ feed_id: BOB_FEED, item_key: 'ep2' });
});

describe('set_playback', () => {
  it('moves a position backward when p_at is newer', async () => {
    await setPlayback(alice, EP1, 600, '2026-11-20T10:00:00Z');
    await setPlayback(alice, EP1, 120, '2026-11-20T10:01:00Z');
    assert.strictEqual(await positionOf(ALICE), 120);
  });

  it('ignores an older p_at', async () => {
    await setPlayback(alice, EP1, 600, '2026-11-20T10:00:00Z');
    await setPlayback(alice, EP1, 30, '2026-11-20T09:00:00Z');
    await setPlayback(alice, EP1, 31, '2026-11-20T10:00:00Z');
    assert.strictEqual(await positionOf(ALICE), 600);
  });

  it('clamps a negative position to 0', async () => {
    await setPlayback(alice, EP1, -5, '2026-11-20T10:00:00Z');
    assert.strictEqual(await positionOf(ALICE), 0);
  });

  it('rejects a far-future p_at', async () => {
    const result = await rejection(setPlayback(alice, EP1, 10, new Date(Date.now() + 60 * 60 * 1000).toISOString()));
    assert.strictEqual(result.code, '23514');
  });

  it('refuses a position on another user’s private item', async () => {
    assert.strictEqual((await rejection(setPlayback(alice, EP2, 10, '2026-11-20T10:00:00Z'))).code, '42501');
    await setPlayback(bob, EP2, 10, '2026-11-20T10:00:00Z');
    assert.strictEqual(await positionOf(BOB, EP2), 10);
  });

  it('isolates users', async () => {
    await setPlayback(alice, EP1, 100, '2026-11-20T10:00:00Z');
    await setPlayback(bob, EP1, 200, '2026-11-20T10:00:00Z');
    const seen = await as(db, alice, () =>
      db.query<{ user_id: string; position_s: number }>('select user_id, position_s from public.playback_state'),
    );
    assert.deepStrictEqual(seen.rows, [{ user_id: ALICE, position_s: 100 }]);
    const forged = await rejection(
      as(db, alice, () =>
        db.query(`insert into public.playback_state (user_id, item_id, position_s) values ('${BOB}', ${EP1}, 5)`),
      ),
    );
    assert.strictEqual(forged.code, '42501');
    assert.strictEqual(await positionOf(BOB), 200);
  });

  it('cascades on user and item deletion', async () => {
    await setPlayback(alice, EP1, 100, '2026-11-20T10:00:00Z');
    await setPlayback(bob, EP1, 200, '2026-11-20T10:00:00Z');
    await setPlayback(bob, EP2, 300, '2026-11-20T10:00:00Z');
    await db.exec(`delete from auth.users where id = '${ALICE}'`);
    assert.strictEqual(await positionOf(ALICE), undefined);
    await db.exec(`delete from public.items where id = ${EP2}`);
    const left = await db.query<{ item_id: number }>('select item_id::int from public.playback_state');
    assert.deepStrictEqual(left.rows, [{ item_id: EP1 }]);
  });
});
