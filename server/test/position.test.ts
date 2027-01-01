import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, rejection, resetData } from './harness.ts';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const a: Actor = { role: 'authenticated', claims: { sub: A, is_anonymous: true } };
const b: Actor = { role: 'authenticated', claims: { sub: B, is_anonymous: true } };

let db: PGlite;

const setPosition = (actor: Actor, timeline: string, at: string, id: number) =>
  as(db, actor, () => db.query('select public.set_reading_position($1, $2, $3)', [timeline, at, id]));

const positions = (actor: Actor) =>
  as(db, actor, () =>
    db.query<{ timeline: string; top_item_id: number }>(
      'select timeline, top_item_id from public.reading_state order by timeline',
    ),
  );

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`insert into auth.users (id, is_anonymous) values ('${A}', true), ('${B}', true)`);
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

  it('is closed to anon', async () => {
    assert.strictEqual(
      (await rejection(as(db, { role: 'anon' }, () => db.query('select * from public.reading_state')))).code,
      '42501',
    );
  });
});
