import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

beforeAll(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`insert into auth.users (id, is_anonymous) values ('${A}', true), ('${B}', true)`);
});

describe('preferences', () => {
  it('stores one row per user with defaults', async () => {
    await upsert(a, `18, 'paper', 'iowan'`);
    await upsert(a, `19, 'grey', 'sf'`);
    const rows = await as(db, a, () => db.query<{ text_size: number; theme: string; appearance: string }>('select text_size, theme, appearance from public.preferences'));
    expect(rows.rows).toEqual([{ text_size: 19, theme: 'grey', appearance: 'system' }]);
  });

  it.each([`13, 'white', 'charter'`, `25, 'white', 'charter'`, `17, 'sepia', 'charter'`, `17, 'white', 'comic'`])(
    'rejects %s',
    async (values) => {
      expect((await rejection(upsert(a, values))).code).toBe('23514');
    },
  );

  it('isolates users', async () => {
    await upsert(a, `18, 'paper', 'iowan'`);
    expect((await as(db, b, () => db.query('select * from public.preferences'))).rows).toHaveLength(0);
  });

  it('is closed to anon', async () => {
    expect((await rejection(as(db, { role: 'anon' }, () => db.query('select * from public.preferences')))).code).toBe('42501');
  });
});
