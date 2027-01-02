import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { type Actor, as, createDb, maker, rejection, resetData, signedIn, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const A = userId(1);
const B = userId(2);
const a = signedIn(A);
const b = signedIn(B);

const db = await createDb();
const make = maker(db);

const setPosition = (actor: Actor, timeline: string, at: string, id: number) =>
  pgliteRpc(db, actor)('set_reading_position', { p_timeline: timeline, p_sort_at: at, p_item_id: id });

const positions = (actor: Actor) =>
  as(db, actor, () =>
    db.query<{ timeline: string; top_item_id: number }>(
      'select timeline, top_item_id from public.reading_state order by timeline',
    ),
  );

beforeEach(async () => {
  await resetData(db);
  await make.user({ id: A });
  await make.user({ id: B });
});

describe('set_reading_position', () => {
  it('only moves forward', async () => {
    await setPosition(a, 'feed', '2026-11-20T10:00:00Z', 5);
    await setPosition(a, 'feed', '2026-11-20T09:00:00Z', 9);
    assert.deepStrictEqual((await positions(a)).rows, [{ timeline: 'feed', top_item_id: 5 }]);
    await setPosition(a, 'feed', '2026-11-20T10:00:00Z', 6);
    assert.deepStrictEqual((await positions(a)).rows, [{ timeline: 'feed', top_item_id: 6 }]);
  });

  it('keeps one row per timeline', async () => {
    await setPosition(a, 'feed', '2026-11-20T10:00:00Z', 5);
    await setPosition(a, 'tag:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-11-20T10:00:00Z', 5);
    await setPosition(a, 'page:bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '2026-11-20T10:00:00Z', 5);
    assert.strictEqual((await positions(a)).rows.length, 3);
  });

  it('rejects an unknown timeline key', async () => {
    assert.strictEqual((await rejection(setPosition(a, 'everything', '2026-11-20T10:00:00Z', 5))).code, '23514');
  });

  it('isolates users', async () => {
    await setPosition(a, 'feed', '2026-11-20T10:00:00Z', 5);
    assert.strictEqual((await positions(b)).rows.length, 0);
    const forged = await rejection(
      as(db, b, () =>
        db.query(
          `insert into public.reading_state (user_id, timeline, top_sort_at, top_item_id) values ($1, 'feed', now(), 1)`,
          [A],
        ),
      ),
    );
    assert.strictEqual(forged.code, '42501');
  });
});
