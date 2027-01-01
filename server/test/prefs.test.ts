import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, rejection, resetData } from './harness.ts';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const a: Actor = { role: 'authenticated', claims: { sub: A, is_anonymous: true } };
const b: Actor = { role: 'authenticated', claims: { sub: B, is_anonymous: true } };

let db: PGlite;

const upsert = (actor: Actor, values: string) =>
  as(db, actor, () =>
    db.exec(`insert into public.preferences (text_size, theme, font) values (${values})
             on conflict (user_id) do update set text_size = excluded.text_size, theme = excluded.theme, font = excluded.font`),
  );

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`insert into auth.users (id, is_anonymous) values ('${A}', true), ('${B}', true)`);
});

describe('preferences', () => {
  it('stores one row per user with defaults', async () => {
    await upsert(a, `18, 'paper', 'iowan'`);
    await upsert(a, `19, 'quiet', 'seravek'`);
    const rows = await as(db, a, () =>
      db.query(
        'select text_size, theme, appearance, font, bold, customize, line_spacing, letter_spacing, word_spacing, margins, justify from public.preferences',
      ),
    );
    assert.deepStrictEqual(rows.rows, [
      {
        text_size: 19,
        theme: 'quiet',
        appearance: 'system',
        font: 'seravek',
        bold: false,
        customize: false,
        line_spacing: 2,
        letter_spacing: 0,
        word_spacing: 0,
        margins: 2,
        justify: false,
      },
    ]);
  });

  it('defaults to the Original theme', async () => {
    await as(db, a, () => db.exec('insert into public.preferences default values'));
    const rows = await as(db, a, () => db.query('select theme, font from public.preferences'));
    assert.deepStrictEqual(rows.rows, [{ theme: 'original', font: 'charter' }]);
  });

  it('accepts every theme', async () => {
    for (const theme of ['original', 'quiet', 'paper', 'bold', 'calm', 'focus'])
      await upsert(a, `17, '${theme}', 'charter'`);
  });

  for (const values of [
    `13, 'original', 'charter'`,
    `25, 'original', 'charter'`,
    `17, 'white', 'charter'`,
    `17, 'night', 'charter'`,
    `17, 'original', 'helvetica'`,
  ]) {
    it(`rejects ${values}`, async () => {
      assert.strictEqual((await rejection(upsert(a, values))).code, '23514');
    });
  }

  for (const column of ['line_spacing', 'letter_spacing', 'word_spacing', 'margins']) {
    it(`keeps ${column} on the five slider stops`, async () => {
      for (const bad of [-1, 5]) {
        const err = await rejection(
          as(db, a, () => db.exec(`insert into public.preferences (${column}) values (${bad})`)),
        );
        assert.strictEqual(err.code, '23514');
      }
    });
  }

  it('isolates users', async () => {
    await upsert(a, `18, 'paper', 'iowan'`);
    assert.strictEqual((await as(db, b, () => db.query('select * from public.preferences'))).rows.length, 0);
    const updated = await as(db, b, () => db.query(`update public.preferences set theme = 'focus' returning user_id`));
    assert.strictEqual(updated.rows.length, 0);
    const spoof = await rejection(
      as(db, b, () => db.exec(`insert into public.preferences (user_id, theme) values ('${A}', 'focus')`)),
    );
    assert.strictEqual(spoof.code, '42501');
    const still = await as(db, a, () => db.query<{ theme: string }>('select theme from public.preferences'));
    assert.deepStrictEqual(still.rows, [{ theme: 'paper' }]);
  });

  it('keeps show_shorts off by default, lets its owner turn it on, and hides it from others', async () => {
    await as(db, a, () => db.exec('insert into public.preferences default values'));
    assert.deepStrictEqual((await as(db, a, () => db.query('select show_shorts from public.preferences'))).rows, [
      { show_shorts: false },
    ]);
    await as(db, a, () => db.exec('update public.preferences set show_shorts = true'));
    assert.deepStrictEqual((await as(db, a, () => db.query('select show_shorts from public.preferences'))).rows, [
      { show_shorts: true },
    ]);
    assert.strictEqual((await as(db, b, () => db.query('select show_shorts from public.preferences'))).rows.length, 0);
    assert.strictEqual(
      (await as(db, b, () => db.query('update public.preferences set show_shorts = false returning 1'))).rows.length,
      0,
    );
  });

  it('is closed to anon', async () => {
    assert.strictEqual(
      (await rejection(as(db, { role: 'anon' }, () => db.query('select * from public.preferences')))).code,
      '42501',
    );
  });
});
