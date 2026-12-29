import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import { as, createDb, rejection, resetData, type Actor } from './harness.ts';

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
    const rows = await as(db, a, () => db.query('select text_size, theme, appearance, font, bold, customize, line_spacing, letter_spacing, word_spacing, margins, justify from public.preferences'));
    assert.deepStrictEqual(rows.rows, [
      { text_size: 19, theme: 'quiet', appearance: 'system', font: 'seravek', bold: false, customize: false, line_spacing: 2, letter_spacing: 0, word_spacing: 0, margins: 2, justify: false },
    ]);
  });

  it('defaults to the Original theme', async () => {
    await as(db, a, () => db.exec('insert into public.preferences default values'));
    const rows = await as(db, a, () => db.query('select theme, font from public.preferences'));
    assert.deepStrictEqual(rows.rows, [{ theme: 'original', font: 'charter' }]);
  });

  for (const theme of ['original', 'quiet', 'paper', 'bold', 'calm', 'focus']) {
    it(`accepts the ${theme} theme`, async () => {
    await upsert(a, `17, '${theme}', 'charter'`);
  });
  }

  for (const values of [`13, 'original', 'charter'`, `25, 'original', 'charter'`, `17, 'white', 'charter'`, `17, 'night', 'charter'`, `17, 'original', 'helvetica'`]) {
    it(`rejects ${values}`, async () => {
      assert.strictEqual((await rejection(upsert(a, values))).code, '23514');
    });
  }

  for (const column of ['line_spacing', 'letter_spacing', 'word_spacing', 'margins']) {
    it(`keeps ${column} on the five slider stops`, async () => {
    for (const bad of [-1, 5]) {
      const err = await rejection(as(db, a, () => db.exec(`insert into public.preferences (${column}) values (${bad})`)));
      assert.strictEqual(err.code, '23514');
    }
  });
  }

  it('isolates users', async () => {
    await upsert(a, `18, 'paper', 'iowan'`);
    assert.strictEqual((await as(db, b, () => db.query('select * from public.preferences'))).rows.length, 0);
  });

  it('is closed to anon', async () => {
    assert.strictEqual((await rejection(as(db, { role: 'anon' }, () => db.query('select * from public.preferences')))).code, '42501');
  });
});

describe('books panel migration', () => {
  const MIGRATION = '20261215000008_phase3_books_panel.sql';

  it('maps old themes and fonts and resets spacing', async () => {
    const old = await createDb(MIGRATION);
    const users = ['11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333', '44444444-4444-4444-4444-444444444444'];
    await old.exec(`
      insert into auth.users (id, is_anonymous) values ${users.map((id) => `('${id}', true)`).join(', ')};
      insert into public.preferences (user_id, theme, font, line_spacing, letter_spacing) values
        ('${users[0]}', 'white', 'iowan', 'loose', 'wide'),
        ('${users[1]}', 'paper', 'avenir', 'tight', 'tight'),
        ('${users[2]}', 'grey', 'helvetica', 'normal', 'normal'),
        ('${users[3]}', 'night', 'georgia', 'normal', 'normal');
    `);
    await old.exec(readFileSync(new URL(`../../../../supabase/migrations/${MIGRATION}`, import.meta.url), 'utf8'));
    const rows = await old.query('select theme, font, line_spacing, letter_spacing, bold, customize from public.preferences order by user_id');
    assert.deepStrictEqual(rows.rows, [
      { theme: 'original', font: 'iowan', line_spacing: 2, letter_spacing: 0, bold: false, customize: false },
      { theme: 'paper', font: 'sf', line_spacing: 2, letter_spacing: 0, bold: false, customize: false },
      { theme: 'quiet', font: 'sf', line_spacing: 2, letter_spacing: 0, bold: false, customize: false },
      { theme: 'original', font: 'georgia', line_spacing: 2, letter_spacing: 0, bold: false, customize: false },
    ]);
    await old.close();
  });
});
