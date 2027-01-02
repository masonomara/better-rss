import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { type Actor, as, createDb, feedId, maker, rejection, resetData, signedIn, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const A = userId(1);
const B = userId(2);
const FEED = feedId(1);

const a = signedIn(A);
const b = signedIn(B);

const db = await createDb();
const make = maker(db);
let itemIds: number[];

beforeEach(async () => {
  await resetData(db);
  await make.user({ id: A });
  await make.user({ id: B });
  await make.feed({ id: FEED });
  const hoursAgo = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString();
  itemIds = [
    await make.item({ feed_id: FEED, title: 'One', sort_at: hoursAgo(3) }),
    await make.item({ feed_id: FEED, title: 'Two', sort_at: hoursAgo(2) }),
    await make.item({ feed_id: FEED, title: 'Three', sort_at: hoursAgo(1) }),
  ];
});

const save = (actor: Actor, table: 'bookmarks' | 'likes', item: number | undefined, at = 'now()') =>
  as(db, actor, () =>
    db.query(`insert into public.${table} (item_id, created_at) values ($1, ${at}) on conflict do nothing`, [item]),
  );

const saved = (actor: Actor, list: 'bookmarks' | 'likes') => pgliteRpc(db, actor)('get_saved', { p_list: list });

for (const table of ['bookmarks', 'likes'] as const) {
  describe(`${table}`, () => {
    it('isolates users', async () => {
      await save(a, table, itemIds[0]);
      assert.strictEqual((await saved(a, table)).length, 1);
      assert.strictEqual((await saved(b, table)).length, 0);
      const peek = await as(db, b, () => db.query(`select * from public.${table}`));
      assert.strictEqual(peek.rows.length, 0);
    });

    it('ignores a duplicate save', async () => {
      await save(a, table, itemIds[0]);
      await save(a, table, itemIds[0]);
      assert.strictEqual((await saved(a, table)).length, 1);
    });

    it('rejects a created_at far in the future', async () => {
      const failure = await rejection(save(a, table, itemIds[0], `now() + interval '1 hour'`));
      assert.strictEqual(failure.code, '23514');
    });

    it('accepts a created_at in the past (an offline save replayed later)', async () => {
      await save(a, table, itemIds[0], `now() - interval '5 hours'`);
      assert.strictEqual((await saved(a, table)).length, 1);
    });

    it('lists newest saved first', async () => {
      await save(a, table, itemIds[0], `now() - interval '3 hours'`);
      await save(a, table, itemIds[2], `now() - interval '1 hour'`);
      await save(a, table, itemIds[1], `now() - interval '2 hours'`);
      assert.deepStrictEqual(
        (await saved(a, table)).map((row) => row.title),
        ['Three', 'Two', 'One'],
      );
    });

    it('refuses to delete a saved item', async () => {
      await save(a, table, itemIds[0]);
      const failure = await rejection(db.exec(`delete from public.items where id = ${itemIds[0]}`));
      assert.strictEqual(failure.code, '23503');
    });

    it('cascades when the user is deleted', async () => {
      await save(a, table, itemIds[0]);
      await db.exec(`delete from auth.users where id = '${A}'`);
      const rows = await db.query(`select * from public.${table}`);
      assert.strictEqual(rows.rows.length, 0);
    });

    it('lets a user remove their own save but not another user’s', async () => {
      await save(a, table, itemIds[0]);
      await as(db, b, () => db.exec(`delete from public.${table}`));
      assert.strictEqual((await saved(a, table)).length, 1);
      await as(db, a, () => db.exec(`delete from public.${table}`));
      assert.strictEqual((await saved(a, table)).length, 0);
    });
  });
}

describe('get_saved', () => {
  it('keeps the two lists separate', async () => {
    await save(a, 'bookmarks', itemIds[0]);
    await save(a, 'likes', itemIds[1]);
    assert.deepStrictEqual(
      (await saved(a, 'bookmarks')).map((row) => row.title),
      ['One'],
    );
    assert.deepStrictEqual(
      (await saved(a, 'likes')).map((row) => row.title),
      ['Two'],
    );
  });
});

const A_ACCOUNT = signedIn(A, false);
const B_ACCOUNT = signedIn(B, false);

describe('profiles', () => {
  beforeEach(async () => {
    await db.exec(`update auth.users set is_anonymous = false where id in ('${A}', '${B}')`);
  });

  const validAvatar = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

  const upsertProfile = (actor: Actor, preferredName: string | null, avatarData: string | null = null) =>
    as(db, actor, () =>
      db.query(
        `insert into public.profiles (preferred_name, avatar_data) values ($1, $2)
         on conflict (user_id) do update set preferred_name = excluded.preferred_name, avatar_data = excluded.avatar_data, updated_at = now()`,
        [preferredName, avatarData],
      ),
    );

  it('refuses a guest', async () => {
    const failure = await rejection(upsertProfile(a, 'Mason'));
    assert.strictEqual(failure.code, '42501');
  });

  it('lets an account upsert, update, clear, and delete its own profile', async () => {
    await upsertProfile(A_ACCOUNT, 'Mason', validAvatar);
    const first = await as(db, A_ACCOUNT, () =>
      db.query<{ preferred_name: string | null; avatar_data: string | null }>(
        'select preferred_name, avatar_data from public.profiles',
      ),
    );
    assert.deepStrictEqual(first.rows, [{ preferred_name: 'Mason', avatar_data: validAvatar }]);

    await upsertProfile(A_ACCOUNT, 'Mason O', null);
    const second = await as(db, A_ACCOUNT, () =>
      db.query<{ preferred_name: string | null; avatar_data: string | null }>(
        'select preferred_name, avatar_data from public.profiles',
      ),
    );
    assert.deepStrictEqual(second.rows, [{ preferred_name: 'Mason O', avatar_data: null }]);

    await as(db, A_ACCOUNT, () => db.exec('delete from public.profiles'));
    assert.strictEqual((await as(db, A_ACCOUNT, () => db.query('select * from public.profiles'))).rows.length, 0);
  });

  for (const badName of ['', '   ', 'x'.repeat(51)]) {
    it(`rejects invalid preferred_name (${badName.length} chars)`, async () => {
      const failure = await rejection(upsertProfile(A_ACCOUNT, badName));
      assert.strictEqual(failure.code, '23514');
    });
  }

  for (const badAvatar of [
    'https://example.com/avatar.jpg',
    'data:image/svg+xml;base64,PHN2Zz4=',
    `data:image/jpeg;base64,${'A'.repeat(100001)}`,
    'data:image/jpeg;base64,not valid!',
  ]) {
    it('rejects invalid avatar_data', async () => {
      const failure = await rejection(upsertProfile(A_ACCOUNT, 'Mason', badAvatar));
      assert.strictEqual(failure.code, '23514');
    });
  }

  it('hides every profile from other users and rejects cross-user writes', async () => {
    await upsertProfile(A_ACCOUNT, 'Mason', validAvatar);
    const peek = await as(db, B_ACCOUNT, () => db.query('select * from public.profiles'));
    assert.strictEqual(peek.rows.length, 0);
    const spoof = await rejection(
      as(db, B_ACCOUNT, () =>
        db.query(`insert into public.profiles (user_id, preferred_name) values ($1, 'Hack')`, [A]),
      ),
    );
    assert.strictEqual(spoof.code, '42501');
  });

  it('is deleted with the user', async () => {
    await upsertProfile(A_ACCOUNT, 'Mason', validAvatar);
    await db.exec(`delete from auth.users where id = '${A}'`);
    assert.strictEqual((await db.query('select * from public.profiles')).rows.length, 0);
  });
});

const TAG_A = 'a0000000-0000-0000-0000-00000000000a';
const TAG_B = 'b0000000-0000-0000-0000-00000000000b';
const TAG_C = 'c0000000-0000-0000-0000-00000000000c';

describe('feed tags', () => {
  beforeEach(async () => {
    await make.follow(A, FEED);
  });

  const ensureTag = (actor: Actor, id: string, name: string) =>
    pgliteRpc(db, actor)('ensure_tag', { p_id: id, p_name: name });

  const tagFeed = (actor: Actor, tag: string) =>
    as(db, actor, () => db.query('insert into public.feed_tags (feed_id, tag_id) values ($1, $2)', [FEED, tag]));

  it('creates a tag once however many times the same name arrives', async () => {
    assert.strictEqual(await ensureTag(a, TAG_A, 'News'), TAG_A);
    assert.strictEqual(await ensureTag(a, TAG_B, '  news '), TAG_A);
    assert.strictEqual((await as(db, a, () => db.query('select * from public.tags'))).rows.length, 1);
  });

  it('lets two users use the same tag name', async () => {
    await ensureTag(a, TAG_A, 'News');
    assert.strictEqual(await ensureTag(b, TAG_B, 'News'), TAG_B);
  });

  it('refuses an empty or overlong name', async () => {
    assert.strictEqual((await rejection(ensureTag(a, TAG_A, '   '))).code, '23514');
    assert.strictEqual((await rejection(ensureTag(a, TAG_A, 'x'.repeat(41)))).code, '23514');
  });

  it('tags a followed feed and lists it through get_tags', async () => {
    await ensureTag(a, TAG_A, 'News');
    await ensureTag(a, TAG_B, 'Art');
    await tagFeed(a, TAG_A);
    const tags = await pgliteRpc(db, a)('get_tags');
    assert.deepStrictEqual(
      tags.map(({ name, feed_ids }) => ({ name, feed_ids })),
      [
        { name: 'Art', feed_ids: [] },
        { name: 'News', feed_ids: [FEED] },
      ],
    );
  });

  it('refuses a feed the user does not follow', async () => {
    await ensureTag(b, TAG_B, 'News');
    const failure = await rejection(tagFeed(b, TAG_B));
    assert.strictEqual(failure.code, '23503');
  });

  it('refuses another user’s tag even on a feed both follow', async () => {
    await make.follow(B, FEED);
    await ensureTag(b, TAG_B, 'News');
    const failure = await rejection(tagFeed(a, TAG_B));
    assert.strictEqual(failure.code, '23503');
  });

  it('drops a feed’s tags when the feed is unfollowed, and keeps the tag', async () => {
    await ensureTag(a, TAG_A, 'News');
    await tagFeed(a, TAG_A);
    await as(db, a, () => db.exec(`delete from public.follows where feed_id = '${FEED}'`));
    assert.strictEqual((await db.query('select * from public.feed_tags')).rows.length, 0);
    assert.strictEqual((await db.query('select * from public.tags')).rows.length, 1);
  });

  it('removes its assignments when a tag is deleted', async () => {
    await ensureTag(a, TAG_A, 'News');
    await tagFeed(a, TAG_A);
    await as(db, a, () => db.exec(`delete from public.tags where id = '${TAG_A}'`));
    assert.strictEqual((await db.query('select * from public.feed_tags')).rows.length, 0);
  });

  it('keeps tags private', async () => {
    await ensureTag(a, TAG_A, 'News');
    await ensureTag(a, TAG_C, 'Art');
    assert.strictEqual((await as(db, b, () => db.query('select * from public.tags'))).rows.length, 0);
    assert.deepStrictEqual(await pgliteRpc(db, b)('get_tags'), []);
  });
});

const COLLECTION_A = 'ca000000-0000-0000-0000-00000000000a';
const COLLECTION_B = 'cb000000-0000-0000-0000-00000000000b';

describe('collections and bookmark places', () => {
  const ensureCollection = (actor: Actor, id: string, name: string) =>
    pgliteRpc(db, actor)('ensure_collection', { p_id: id, p_name: name });

  const place = (actor: Actor, item: number | undefined, collection: string | null) =>
    as(db, actor, () =>
      db.query(
        `insert into public.bookmarks (item_id, created_at, collection_id) values ($1, now(), $2)
         on conflict (user_id, item_id) do update set collection_id = excluded.collection_id`,
        [item, collection],
      ),
    );

  const placed = async (actor: Actor) =>
    (await saved(actor, 'bookmarks'))
      .map(({ title, collection_id }) => ({ title, collection_id }))
      .sort((x, y) => x.title.localeCompare(y.title));

  it('creates a collection once however many times the same name arrives', async () => {
    assert.strictEqual(await ensureCollection(a, COLLECTION_A, 'Recipes'), COLLECTION_A);
    assert.strictEqual(await ensureCollection(a, COLLECTION_B, 'recipes'), COLLECTION_A);
  });

  it('saves into a collection and reports the place through get_saved', async () => {
    await ensureCollection(a, COLLECTION_A, 'Recipes');
    await place(a, itemIds[0], COLLECTION_A);
    await place(a, itemIds[1], null);
    assert.deepStrictEqual(await placed(a), [
      { title: 'One', collection_id: COLLECTION_A },
      { title: 'Two', collection_id: null },
    ]);
  });

  it('moves an article with the same write that saves it', async () => {
    await ensureCollection(a, COLLECTION_A, 'Recipes');
    await ensureCollection(a, COLLECTION_B, 'Later');
    await place(a, itemIds[0], COLLECTION_A);
    await place(a, itemIds[0], COLLECTION_B);
    assert.deepStrictEqual(await placed(a), [{ title: 'One', collection_id: COLLECTION_B }]);
    await place(a, itemIds[0], null);
    assert.deepStrictEqual(await placed(a), [{ title: 'One', collection_id: null }]);
  });

  it('drops a deleted collection’s articles back into Bookmarks', async () => {
    await ensureCollection(a, COLLECTION_A, 'Recipes');
    await place(a, itemIds[0], COLLECTION_A);
    await as(db, a, () => db.exec(`delete from public.collections where id = '${COLLECTION_A}'`));
    assert.deepStrictEqual(await placed(a), [{ title: 'One', collection_id: null }]);
  });

  it('refuses another user’s collection', async () => {
    await ensureCollection(b, COLLECTION_B, 'Recipes');
    const failure = await rejection(place(a, itemIds[0], COLLECTION_B));
    assert.strictEqual(failure.code, '23503');
  });

  it('keeps collections private and refuses an empty name', async () => {
    await ensureCollection(a, COLLECTION_A, 'Recipes');
    assert.strictEqual((await as(db, b, () => db.query('select * from public.collections'))).rows.length, 0);
    assert.strictEqual((await rejection(ensureCollection(a, COLLECTION_B, ' '))).code, '23514');
  });

  it('lists likes with no place', async () => {
    await save(a, 'likes', itemIds[0]);
    const likes = await saved(a, 'likes');
    assert.deepStrictEqual(
      likes.map((row) => row.collection_id),
      [null],
    );
  });

  it('still answers the Phase 1 call shape', async () => {
    await save(a, 'bookmarks', itemIds[0]);
    const rows = await saved(a, 'bookmarks');
    assert.deepStrictEqual(
      rows.map((row) => row.title),
      ['One'],
    );
    assert.ok(rows[0]?.saved_at);
  });
});

describe('writes for another user', () => {
  it('blocks user B from inserting as user A or reading user A rows across library tables', async () => {
    const [item] = itemIds as [number];
    await make.follow(A, FEED);
    await make.follow(B, FEED);
    await make.row('tags', { id: TAG_A, user_id: A, name: 'News' });
    await make.row('collections', { id: COLLECTION_A, user_id: A, name: 'Recipes' });
    await make.row('feed_tags', { user_id: A, feed_id: FEED, tag_id: TAG_A });
    await make.row('bookmarks', { user_id: A, item_id: item, collection_id: COLLECTION_A });
    await make.row('likes', { user_id: A, item_id: item });

    const cases: { table: string; sql: string; params: unknown[] }[] = [
      {
        table: 'bookmarks',
        sql: 'insert into public.bookmarks (user_id, item_id) values ($1, $2)',
        params: [A, itemIds[1]],
      },
      {
        table: 'likes',
        sql: 'insert into public.likes (user_id, item_id) values ($1, $2)',
        params: [A, itemIds[1]],
      },
      {
        table: 'tags',
        sql: 'insert into public.tags (user_id, name) values ($1, $2)',
        params: [A, 'Spoof'],
      },
      {
        table: 'collections',
        sql: 'insert into public.collections (user_id, name) values ($1, $2)',
        params: [A, 'Spoof'],
      },
      {
        table: 'feed_tags',
        sql: 'insert into public.feed_tags (user_id, feed_id, tag_id) values ($1, $2, $3)',
        params: [A, FEED, TAG_A],
      },
    ];

    await as(db, b, async () => {
      for (const testCase of cases) {
        const failure = await rejection(db.query(testCase.sql, testCase.params));
        assert.strictEqual(failure.code, '42501', `${testCase.table} spoof insert`);
        const rows = await db.query(`select * from public.${testCase.table}`);
        assert.strictEqual(rows.rows.length, 0, `${testCase.table} read isolation`);
      }
    });
  });
});
