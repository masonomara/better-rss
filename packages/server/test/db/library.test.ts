import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, rejection, resetData, type Actor } from './harness.ts';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const FEED = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const a: Actor = { role: 'authenticated', claims: { sub: A, is_anonymous: true } };
const b: Actor = { role: 'authenticated', claims: { sub: B, is_anonymous: true } };

let db: PGlite;
let itemIds: number[];

beforeAll(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into auth.users (id, is_anonymous) values ('${A}', true), ('${B}', true);
    insert into public.feeds (id, url, title) values ('${FEED}', 'https://a.test/feed', 'A');
    insert into public.items (feed_id, item_key, title, first_seen_at, sort_at) values
      ('${FEED}', 'one', 'One', now(), now() - interval '3 hours'),
      ('${FEED}', 'two', 'Two', now(), now() - interval '2 hours'),
      ('${FEED}', 'three', 'Three', now(), now() - interval '1 hour');
  `);
  itemIds = (await db.query<{ id: number }>('select id from public.items order by id')).rows.map((row) => row.id);
});

const save = (actor: Actor, table: 'bookmarks' | 'likes', item: number | undefined, at = 'now()') =>
  as(db, actor, () => db.query(`insert into public.${table} (item_id, created_at) values ($1, ${at}) on conflict do nothing`, [item]));

const saved = (actor: Actor, list: 'bookmarks' | 'likes' | 'favorites') =>
  as(db, actor, () => db.query<{ title: string }>('select title from public.get_saved($1)', [list]));

describe.each(['bookmarks', 'likes'] as const)('%s', (table) => {
  it('isolates users', async () => {
    await save(a, table, itemIds[0]);
    expect((await saved(a, table)).rows).toHaveLength(1);
    expect((await saved(b, table)).rows).toHaveLength(0);
    const peek = await as(db, b, () => db.query(`select * from public.${table}`));
    expect(peek.rows).toHaveLength(0);
  });

  it('ignores a duplicate save', async () => {
    await save(a, table, itemIds[0]);
    await save(a, table, itemIds[0]);
    expect((await saved(a, table)).rows).toHaveLength(1);
  });

  it('rejects a created_at far in the future', async () => {
    const failure = await rejection(save(a, table, itemIds[0], `now() + interval '1 hour'`));
    expect(failure.code).toBe('23514');
  });

  it('accepts a created_at in the past (an offline save replayed later)', async () => {
    await save(a, table, itemIds[0], `now() - interval '5 hours'`);
    expect((await saved(a, table)).rows).toHaveLength(1);
  });

  it('lists newest saved first', async () => {
    await save(a, table, itemIds[0], `now() - interval '3 hours'`);
    await save(a, table, itemIds[2], `now() - interval '1 hour'`);
    await save(a, table, itemIds[1], `now() - interval '2 hours'`);
    expect((await saved(a, table)).rows.map((row) => row.title)).toEqual(['Three', 'Two', 'One']);
  });

  it('refuses to delete a saved item', async () => {
    await save(a, table, itemIds[0]);
    const failure = await rejection(db.exec(`delete from public.items where id = ${itemIds[0]}`));
    expect(failure.code).toBe('23001');
  });

  it('cascades when the user is deleted', async () => {
    await save(a, table, itemIds[0]);
    await db.exec(`delete from auth.users where id = '${A}'`);
    const rows = await db.query(`select * from public.${table}`);
    expect(rows.rows).toHaveLength(0);
  });

  it('lets a user remove their own save but not another user’s', async () => {
    await save(a, table, itemIds[0]);
    await as(db, b, () => db.exec(`delete from public.${table}`));
    expect((await saved(a, table)).rows).toHaveLength(1);
    await as(db, a, () => db.exec(`delete from public.${table}`));
    expect((await saved(a, table)).rows).toHaveLength(0);
  });

  it('is closed to anon', async () => {
    const failure = await rejection(as(db, { role: 'anon' }, () => db.exec(`insert into public.${table} (user_id, item_id) values ('${A}', ${itemIds[0]})`)));
    expect(failure.code).toBe('42501');
  });
});

describe('get_saved', () => {
  it('keeps the two lists separate', async () => {
    await save(a, 'bookmarks', itemIds[0]);
    await save(a, 'likes', itemIds[1]);
    expect((await saved(a, 'bookmarks')).rows.map((row) => row.title)).toEqual(['One']);
    expect((await saved(a, 'likes')).rows.map((row) => row.title)).toEqual(['Two']);
  });
});

describe('favorites compatibility view', () => {
  const asFavorite = (actor: Actor) => (sql: string, params: (number | undefined)[] = []) => as(db, actor, () => db.query(sql, params));

  it('lets a Phase 1 build upsert, list and delete through the view', async () => {
    const run = asFavorite(a);
    await run('insert into public.favorites (item_id, created_at) values ($1, now()) on conflict (user_id, item_id) do nothing', [itemIds[0]]);
    await run('insert into public.favorites (item_id, created_at) values ($1, now()) on conflict (user_id, item_id) do nothing', [itemIds[0]]);
    expect((await saved(a, 'likes')).rows.map((row) => row.title)).toEqual(['One']);
    expect((await saved(a, 'favorites')).rows.map((row) => row.title)).toEqual(['One']);
    await run('delete from public.favorites where item_id = $1', [itemIds[0]]);
    expect((await saved(a, 'likes')).rows).toHaveLength(0);
  });

  it('keeps likes private to their owner', async () => {
    await save(a, 'likes', itemIds[0]);
    const peek = await as(db, b, () => db.query('select * from public.favorites'));
    expect(peek.rows).toHaveLength(0);
  });

  it('is closed to anon', async () => {
    const failure = await rejection(as(db, { role: 'anon' }, () => db.exec('select * from public.favorites')));
    expect(failure.code).toBe('42501');
  });
});
