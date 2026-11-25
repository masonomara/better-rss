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

const account = (sub: string): Actor => ({ role: 'authenticated', claims: { sub, is_anonymous: false } });
const A_ACCOUNT = account(A);
const B_ACCOUNT = account(B);

describe('profiles', () => {
  beforeEach(async () => {
    await db.exec(`update auth.users set is_anonymous = false where id in ('${A}', '${B}')`);
  });

  const setProfile = (actor: Actor, username: string, nickname: string | null = null) =>
    as(db, actor, () => db.query('select public.set_profile($1, $2)', [username, nickname]));

  it('refuses a guest', async () => {
    const failure = await rejection(setProfile(a, 'mason'));
    expect(failure.code).toBe('42501');
  });

  it.each(['ab', 'a'.repeat(21), 'has space', 'Dash-ed', 'admin', 'betterrss'])('rejects the username %s', async (username) => {
    const failure = await rejection(setProfile(A_ACCOUNT, username));
    expect(failure.code).toBe('22023');
  });

  it('lowercases the name, trims the nickname and lets the user change both', async () => {
    await setProfile(A_ACCOUNT, 'Mason_1', '  Mason O  ');
    const first = await as(db, A_ACCOUNT, () => db.query<{ username: string; nickname: string }>('select username, nickname from public.profiles'));
    expect(first.rows).toEqual([{ username: 'mason_1', nickname: 'Mason O' }]);
    await setProfile(A_ACCOUNT, 'mason_2', '');
    const second = await as(db, A_ACCOUNT, () => db.query<{ username: string; nickname: string | null }>('select username, nickname from public.profiles'));
    expect(second.rows).toEqual([{ username: 'mason_2', nickname: null }]);
  });

  it('refuses a name another account has, in any case', async () => {
    await setProfile(A_ACCOUNT, 'mason');
    const failure = await rejection(setProfile(B_ACCOUNT, 'MASON'));
    expect(failure.code).toBe('23505');
  });

  it('hides every profile from other users', async () => {
    await setProfile(A_ACCOUNT, 'mason');
    const peek = await as(db, B_ACCOUNT, () => db.query('select * from public.profiles'));
    expect(peek.rows).toHaveLength(0);
  });

  it('reports availability without exposing profiles', async () => {
    await setProfile(A_ACCOUNT, 'mason');
    const available = (name: string) =>
      as(db, B_ACCOUNT, () => db.query<{ username_available: boolean }>('select public.username_available($1)', [name])).then(
        (result) => result.rows[0]?.username_available,
      );
    expect(await available(' Mason ')).toBe(false);
    expect(await available('someone_else')).toBe(true);
  });

  it('is deleted with the user', async () => {
    await setProfile(A_ACCOUNT, 'mason');
    await db.exec(`delete from auth.users where id = '${A}'`);
    expect((await db.query('select * from public.profiles')).rows).toHaveLength(0);
  });
});

const TAG_A = 'a0000000-0000-0000-0000-00000000000a';
const TAG_B = 'b0000000-0000-0000-0000-00000000000b';
const TAG_C = 'c0000000-0000-0000-0000-00000000000c';

describe('feed tags', () => {
  beforeEach(async () => {
    await db.exec(`insert into public.follows (user_id, feed_id) values ('${A}', '${FEED}')`);
  });

  const ensureTag = (actor: Actor, id: string, name: string) =>
    as(db, actor, () => db.query<{ ensure_tag: string }>('select public.ensure_tag($1, $2)', [id, name])).then((result) => result.rows[0]?.ensure_tag);

  const tagFeed = (actor: Actor, tag: string) =>
    as(db, actor, () => db.query('insert into public.feed_tags (feed_id, tag_id) values ($1, $2)', [FEED, tag]));

  it('creates a tag once however many times the same name arrives', async () => {
    expect(await ensureTag(a, TAG_A, 'News')).toBe(TAG_A);
    expect(await ensureTag(a, TAG_B, '  news ')).toBe(TAG_A);
    expect((await as(db, a, () => db.query('select * from public.tags'))).rows).toHaveLength(1);
  });

  it('lets two users use the same tag name', async () => {
    await ensureTag(a, TAG_A, 'News');
    expect(await ensureTag(b, TAG_B, 'News')).toBe(TAG_B);
  });

  it('refuses an empty or overlong name', async () => {
    expect((await rejection(ensureTag(a, TAG_A, '   '))).code).toBe('23514');
    expect((await rejection(ensureTag(a, TAG_A, 'x'.repeat(41)))).code).toBe('23514');
  });

  it('tags a followed feed and lists it through get_tags', async () => {
    await ensureTag(a, TAG_A, 'News');
    await ensureTag(a, TAG_B, 'Art');
    await tagFeed(a, TAG_A);
    const tags = await as(db, a, () => db.query<{ name: string; feed_ids: string[] }>('select name, feed_ids from public.get_tags()'));
    expect(tags.rows).toEqual([
      { name: 'Art', feed_ids: [] },
      { name: 'News', feed_ids: [FEED] },
    ]);
  });

  it('refuses a feed the user does not follow', async () => {
    await ensureTag(b, TAG_B, 'News');
    const failure = await rejection(tagFeed(b, TAG_B));
    expect(failure.code).toBe('23503');
  });

  it('refuses another user’s tag even on a feed both follow', async () => {
    await db.exec(`insert into public.follows (user_id, feed_id) values ('${B}', '${FEED}')`);
    await ensureTag(b, TAG_B, 'News');
    const failure = await rejection(tagFeed(a, TAG_B));
    expect(failure.code).toBe('23503');
  });

  it('drops a feed’s tags when the feed is unfollowed, and keeps the tag', async () => {
    await ensureTag(a, TAG_A, 'News');
    await tagFeed(a, TAG_A);
    await as(db, a, () => db.exec(`delete from public.follows where feed_id = '${FEED}'`));
    expect((await db.query('select * from public.feed_tags')).rows).toHaveLength(0);
    expect((await db.query('select * from public.tags')).rows).toHaveLength(1);
  });

  it('removes its assignments when a tag is deleted', async () => {
    await ensureTag(a, TAG_A, 'News');
    await tagFeed(a, TAG_A);
    await as(db, a, () => db.exec(`delete from public.tags where id = '${TAG_A}'`));
    expect((await db.query('select * from public.feed_tags')).rows).toHaveLength(0);
  });

  it('keeps tags private', async () => {
    await ensureTag(a, TAG_A, 'News');
    await ensureTag(a, TAG_C, 'Art');
    expect((await as(db, b, () => db.query('select * from public.tags'))).rows).toHaveLength(0);
    expect((await as(db, b, () => db.query('select * from public.get_tags()'))).rows).toHaveLength(0);
  });
});

const COLLECTION_A = 'ca000000-0000-0000-0000-00000000000a';
const COLLECTION_B = 'cb000000-0000-0000-0000-00000000000b';

describe('collections and bookmark places', () => {
  const ensureCollection = (actor: Actor, id: string, name: string) =>
    as(db, actor, () => db.query<{ ensure_collection: string }>('select public.ensure_collection($1, $2)', [id, name])).then(
      (result) => result.rows[0]?.ensure_collection,
    );

  const place = (actor: Actor, item: number | undefined, collection: string | null) =>
    as(db, actor, () =>
      db.query(
        `insert into public.bookmarks (item_id, created_at, collection_id) values ($1, now(), $2)
         on conflict (user_id, item_id) do update set collection_id = excluded.collection_id`,
        [item, collection],
      ),
    );

  const placed = (actor: Actor) =>
    as(db, actor, () => db.query<{ title: string; collection_id: string | null }>(`select title, collection_id from public.get_saved('bookmarks') order by title`)).then(
      (result) => result.rows,
    );

  it('creates a collection once however many times the same name arrives', async () => {
    expect(await ensureCollection(a, COLLECTION_A, 'Recipes')).toBe(COLLECTION_A);
    expect(await ensureCollection(a, COLLECTION_B, 'recipes')).toBe(COLLECTION_A);
  });

  it('saves into a collection and reports the place through get_saved', async () => {
    await ensureCollection(a, COLLECTION_A, 'Recipes');
    await place(a, itemIds[0], COLLECTION_A);
    await place(a, itemIds[1], null);
    expect(await placed(a)).toEqual([
      { title: 'One', collection_id: COLLECTION_A },
      { title: 'Two', collection_id: null },
    ]);
  });

  it('moves an article with the same write that saves it', async () => {
    await ensureCollection(a, COLLECTION_A, 'Recipes');
    await ensureCollection(a, COLLECTION_B, 'Later');
    await place(a, itemIds[0], COLLECTION_A);
    await place(a, itemIds[0], COLLECTION_B);
    expect(await placed(a)).toEqual([{ title: 'One', collection_id: COLLECTION_B }]);
    await place(a, itemIds[0], null);
    expect(await placed(a)).toEqual([{ title: 'One', collection_id: null }]);
  });

  it('drops a deleted collection’s articles back into Bookmarks', async () => {
    await ensureCollection(a, COLLECTION_A, 'Recipes');
    await place(a, itemIds[0], COLLECTION_A);
    await as(db, a, () => db.exec(`delete from public.collections where id = '${COLLECTION_A}'`));
    expect(await placed(a)).toEqual([{ title: 'One', collection_id: null }]);
  });

  it('refuses another user’s collection', async () => {
    await ensureCollection(b, COLLECTION_B, 'Recipes');
    const failure = await rejection(place(a, itemIds[0], COLLECTION_B));
    expect(failure.code).toBe('23503');
  });

  it('keeps collections private and refuses an empty name', async () => {
    await ensureCollection(a, COLLECTION_A, 'Recipes');
    expect((await as(db, b, () => db.query('select * from public.collections'))).rows).toHaveLength(0);
    expect((await rejection(ensureCollection(a, COLLECTION_B, ' '))).code).toBe('23514');
  });

  it('lists likes with no place', async () => {
    await save(a, 'likes', itemIds[0]);
    const likes = await as(db, a, () => db.query<{ collection_id: string | null }>(`select collection_id from public.get_saved('likes')`));
    expect(likes.rows).toEqual([{ collection_id: null }]);
  });

  it('still answers the Phase 1 call shape', async () => {
    await save(a, 'bookmarks', itemIds[0]);
    const rows = await as(db, a, () => db.query<{ title: string; saved_at: string }>(`select title, saved_at from public.get_saved('bookmarks')`));
    expect(rows.rows.map((row) => row.title)).toEqual(['One']);
  });
});
