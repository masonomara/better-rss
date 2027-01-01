import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, rejection, resetData } from './harness.ts';

const GUEST = '11111111-1111-1111-1111-111111111111';
const ACCOUNT = '22222222-2222-2222-2222-222222222222';
const FEED_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FEED_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const guest: Actor = { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } };
const account: Actor = { role: 'authenticated', claims: { sub: ACCOUNT, is_anonymous: false } };

let db: PGlite;

const mintToken = async () => {
  const result = await as(db, guest, () =>
    db.query<{ create_merge_token: string }>('select public.create_merge_token()'),
  );
  const token = result.rows[0]?.create_merge_token;
  if (!token) throw new Error('no token');
  return token;
};

const merge = (token: string) =>
  as(db, account, () => db.query<{ merge_guest: { moved: number } }>('select public.merge_guest($1)', [token]));

const followsOf = async (user: string) => {
  const result = await db.query<{ feed_id: string }>(
    'select feed_id from public.follows where user_id = $1 order by feed_id',
    [user],
  );
  return result.rows.map((r) => r.feed_id);
};

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into auth.users (id, email, is_anonymous) values ('${GUEST}', null, true), ('${ACCOUNT}', 'b@test.dev', false);
    insert into public.feeds (id, url, title) values ('${FEED_A}', 'https://a.test/feed', 'A'), ('${FEED_B}', 'https://b.test/feed', 'B');
    insert into public.follows (user_id, feed_id) values ('${GUEST}', '${FEED_A}'), ('${GUEST}', '${FEED_B}'), ('${ACCOUNT}', '${FEED_B}');
  `);
});

describe('merge_guest', () => {
  it('moves follows, skips duplicates and deletes the guest', async () => {
    const result = await merge(await mintToken());
    assert.strictEqual(result.rows[0]?.merge_guest.moved, 1);
    assert.deepStrictEqual(await followsOf(ACCOUNT), [FEED_A, FEED_B]);
    assert.deepStrictEqual(await followsOf(GUEST), []);
    const users = await db.query<{ id: string }>('select id from auth.users where id = $1', [GUEST]);
    assert.strictEqual(users.rows.length, 0);
  });

  it('is single-use', async () => {
    const token = await mintToken();
    await merge(token);
    assert.strictEqual((await rejection(merge(token))).code, '22023');
  });

  it('rejects an expired token', async () => {
    const token = await mintToken();
    await db.exec(`update private.merge_tokens set expires_at = now() - interval '1 second'`);
    assert.strictEqual((await rejection(merge(token))).code, '22023');
    assert.strictEqual((await followsOf(GUEST)).length, 2);
  });

  it('rejects a made-up token and leaves the guest alone', async () => {
    assert.strictEqual((await rejection(merge('99999999-9999-9999-9999-999999999999'))).code, '22023');
    assert.strictEqual((await followsOf(GUEST)).length, 2);
  });

  it('refuses anonymous callers', async () => {
    const token = await mintToken();
    const result = await rejection(as(db, guest, () => db.query('select public.merge_guest($1)', [token])));
    assert.strictEqual(result.code, '42501');
  });

  it('is a no-op when merging into yourself', async () => {
    const result = await as(db, guest, () =>
      db.query<{ create_merge_token: string }>('select public.create_merge_token()'),
    );
    await db.exec(`update private.merge_tokens set guest_id = '${ACCOUNT}'`);
    const token = result.rows[0]?.create_merge_token ?? '';
    const merged = await merge(token);
    assert.strictEqual(merged.rows[0]?.merge_guest.moved, 0);
    assert.deepStrictEqual(await followsOf(ACCOUNT), [FEED_B]);
  });

  it('does not delete a non-anonymous user even with a forged token row', async () => {
    const other = '33333333-3333-3333-3333-333333333333';
    await db.exec(`insert into auth.users (id, email, is_anonymous) values ('${other}', 'c@test.dev', false)`);
    const token = '44444444-4444-4444-4444-444444444444';
    await db.exec(`insert into private.merge_tokens (token, guest_id) values ('${token}', '${other}')`);
    await merge(token);
    const users = await db.query<{ id: string }>('select id from auth.users where id = $1', [other]);
    assert.strictEqual(users.rows.length, 1);
  });

  it('never touches or copies a third user’s rows across all merged tables', async () => {
    const other = '33333333-3333-3333-3333-333333333333';
    const otherTag = 'e1000000-0000-0000-0000-00000000000e';
    const otherCollection = 'f1000000-0000-0000-0000-00000000000f';
    await db.exec(`
      insert into auth.users (id, email, is_anonymous) values ('${other}', 'other@test.dev', true);
      insert into public.items (id, feed_id, item_key, first_seen_at, sort_at) overriding system value values
        (10, '${FEED_A}', 'other-item', now(), now());
      insert into public.follows (user_id, feed_id) values ('${other}', '${FEED_A}');
      insert into public.tags (id, user_id, name) values ('${otherTag}', '${other}', 'OtherTag');
      insert into public.feed_tags (user_id, feed_id, tag_id) values ('${other}', '${FEED_A}', '${otherTag}');
      insert into public.collections (id, user_id, name) values ('${otherCollection}', '${other}', 'OtherCol');
      insert into public.bookmarks (user_id, item_id, collection_id) values ('${other}', 10, '${otherCollection}');
      insert into public.likes (user_id, item_id) values ('${other}', 10);
      insert into public.reading_state (user_id, timeline, top_sort_at, top_item_id) values ('${other}', 'feed', '2026-12-01T00:00:00Z', 10);
      insert into public.preferences (user_id, theme) values ('${other}', 'calm');
      insert into private.import_queue (user_id, url) values ('${other}', 'https://other-import.test/');
      insert into public.playback_state (user_id, item_id, position_s) values ('${other}', 10, 77);
    `);

    await merge(await mintToken());

    assert.strictEqual((await db.query(`select 1 from public.follows where user_id = '${other}'`)).rows.length, 1);
    assert.strictEqual(
      (await db.query(`select 1 from public.tags where user_id = '${other}' and id = '${otherTag}'`)).rows.length,
      1,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.tags where user_id = '${ACCOUNT}' and name = 'OtherTag'`)).rows.length,
      0,
    );
    assert.strictEqual((await db.query(`select 1 from public.feed_tags where user_id = '${other}'`)).rows.length, 1);
    assert.strictEqual((await db.query(`select 1 from public.feed_tags where user_id = '${ACCOUNT}'`)).rows.length, 0);
    assert.strictEqual(
      (await db.query(`select 1 from public.collections where user_id = '${other}' and id = '${otherCollection}'`)).rows
        .length,
      1,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.collections where user_id = '${ACCOUNT}' and name = 'OtherCol'`)).rows
        .length,
      0,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.bookmarks where user_id = '${other}' and item_id = 10`)).rows.length,
      1,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.bookmarks where user_id = '${ACCOUNT}' and item_id = 10`)).rows.length,
      0,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.likes where user_id = '${other}' and item_id = 10`)).rows.length,
      1,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.likes where user_id = '${ACCOUNT}' and item_id = 10`)).rows.length,
      0,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.reading_state where user_id = '${other}' and top_item_id = 10`)).rows
        .length,
      1,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.reading_state where user_id = '${ACCOUNT}' and top_item_id = 10`)).rows
        .length,
      0,
    );
    assert.deepStrictEqual(
      (await db.query<{ theme: string }>(`select theme from public.preferences where user_id = '${other}'`)).rows,
      [{ theme: 'calm' }],
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.preferences where user_id = '${ACCOUNT}'`)).rows.length,
      0,
    );
    assert.strictEqual(
      (await db.query(`select 1 from private.import_queue where user_id = '${other}'`)).rows.length,
      1,
    );
    assert.strictEqual(
      (await db.query(`select 1 from private.import_queue where user_id = '${ACCOUNT}'`)).rows.length,
      0,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.playback_state where user_id = '${other}'`)).rows.length,
      1,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.playback_state where user_id = '${ACCOUNT}'`)).rows.length,
      0,
    );
  });
});

describe('create_merge_token', () => {
  it('refuses permanent users', async () => {
    const result = await rejection(as(db, account, () => db.query('select public.create_merge_token()')));
    assert.strictEqual(result.code, '42501');
  });

  it('keeps one live token per guest and sweeps expired ones', async () => {
    await mintToken();
    await mintToken();
    const rows = await db.query<{ n: number }>('select count(*)::int as n from private.merge_tokens');
    assert.strictEqual(rows.rows[0]?.n, 1);
  });
});

describe('merge_guest saves', () => {
  beforeEach(async () => {
    await db.exec(`
      insert into public.items (id, feed_id, item_key, first_seen_at, sort_at) overriding system value values
        (1, '${FEED_A}', 'x', now(), now()), (2, '${FEED_A}', 'y', now(), now());
      insert into public.bookmarks (user_id, item_id) values ('${GUEST}', 1), ('${GUEST}', 2), ('${ACCOUNT}', 2);
      insert into public.likes (user_id, item_id) values ('${GUEST}', 1), ('${ACCOUNT}', 1);
    `);
  });

  const itemsOf = async (table: 'bookmarks' | 'likes', user: string) => {
    const result = await db.query<{ item_id: number }>(
      `select item_id from public.${table} where user_id = $1 order by item_id`,
      [user],
    );
    return result.rows.map((row) => row.item_id);
  };

  it('moves bookmarks and likes, skips duplicates and counts them in moved', async () => {
    const result = await merge(await mintToken());
    assert.deepStrictEqual(await itemsOf('bookmarks', ACCOUNT), [1, 2]);
    assert.deepStrictEqual(await itemsOf('likes', ACCOUNT), [1]);
    assert.strictEqual(result.rows[0]?.merge_guest.moved, 2);
  });

  it('leaves nothing behind for the deleted guest', async () => {
    await merge(await mintToken());
    assert.deepStrictEqual(await itemsOf('bookmarks', GUEST), []);
    assert.deepStrictEqual(await itemsOf('likes', GUEST), []);
  });
});

describe('merge_guest tags, collections and places', () => {
  const G_NEWS = 'a1000000-0000-0000-0000-00000000000a';
  const G_ART = 'a2000000-0000-0000-0000-00000000000a';
  const A_NEWS = 'b1000000-0000-0000-0000-00000000000b';
  const G_RECIPES = 'c1000000-0000-0000-0000-00000000000c';
  const G_LATER = 'c2000000-0000-0000-0000-00000000000c';
  const A_RECIPES = 'd1000000-0000-0000-0000-00000000000d';

  beforeEach(async () => {
    await db.exec(`
      insert into public.items (id, feed_id, item_key, first_seen_at, sort_at) overriding system value values
        (1, '${FEED_A}', 'x', now(), now()), (2, '${FEED_A}', 'y', now(), now()), (3, '${FEED_A}', 'z', now(), now());
      insert into public.tags (id, user_id, name) values
        ('${G_NEWS}', '${GUEST}', 'News'), ('${G_ART}', '${GUEST}', 'Art'), ('${A_NEWS}', '${ACCOUNT}', 'news');
      insert into public.feed_tags (user_id, feed_id, tag_id) values
        ('${GUEST}', '${FEED_A}', '${G_NEWS}'), ('${GUEST}', '${FEED_B}', '${G_ART}');
      insert into public.collections (id, user_id, name) values
        ('${G_RECIPES}', '${GUEST}', 'Recipes'), ('${G_LATER}', '${GUEST}', 'Later'), ('${A_RECIPES}', '${ACCOUNT}', 'recipes');
      insert into public.bookmarks (user_id, item_id, collection_id) values
        ('${GUEST}', 1, '${G_RECIPES}'), ('${GUEST}', 2, '${G_LATER}'), ('${GUEST}', 3, null),
        ('${ACCOUNT}', 3, '${A_RECIPES}');
    `);
  });

  const names = async (table: 'tags' | 'collections', user: string) =>
    (
      await db.query<{ name: string }>(`select name from public.${table} where user_id = $1 order by lower(name)`, [
        user,
      ])
    ).rows.map((row) => row.name);

  const placeOf = async (item: number, user: string) => {
    const result = await db.query<{ name: string | null }>(
      `select c.name from public.bookmarks b left join public.collections c on c.id = b.collection_id where b.user_id = $1 and b.item_id = $2`,
      [user, item],
    );
    return result.rows[0]?.name;
  };

  it('joins tags and collections with the same name, keeping the account’s copy', async () => {
    await merge(await mintToken());
    assert.deepStrictEqual(await names('tags', ACCOUNT), ['Art', 'news']);
    assert.deepStrictEqual(await names('collections', ACCOUNT), ['Later', 'recipes']);
  });

  it('moves feed tags onto the account’s tags', async () => {
    await merge(await mintToken());
    const rows = await db.query<{ feed_id: string; name: string }>(
      `select ft.feed_id, t.name from public.feed_tags ft join public.tags t on t.id = ft.tag_id where ft.user_id = $1 order by t.name`,
      [ACCOUNT],
    );
    assert.deepStrictEqual(rows.rows, [
      { feed_id: FEED_B, name: 'Art' },
      { feed_id: FEED_A, name: 'news' },
    ]);
    const ids = await db.query<{ id: string }>(
      `select id from public.tags where user_id = $1 and lower(name) = 'news'`,
      [ACCOUNT],
    );
    assert.deepStrictEqual(ids.rows, [{ id: A_NEWS }]);
  });

  it('moves bookmarks into the matching collection and keeps the account’s place for a shared article', async () => {
    await merge(await mintToken());
    assert.strictEqual(await placeOf(1, ACCOUNT), 'recipes');
    assert.strictEqual(await placeOf(2, ACCOUNT), 'Later');
    assert.strictEqual(await placeOf(3, ACCOUNT), 'recipes');
  });

  it('leaves nothing behind for the guest', async () => {
    await merge(await mintToken());
    for (const table of ['tags', 'feed_tags', 'collections', 'bookmarks']) {
      const rows = await db.query(`select 1 from public.${table} where user_id = $1`, [GUEST]);
      assert.strictEqual(rows.rows.length, 0);
    }
  });

  it('keeps the account’s profile', async () => {
    await db.exec(
      `insert into public.profiles (user_id, preferred_name, avatar_data) values ('${ACCOUNT}', 'Mason', 'data:image/jpeg;base64,/9j/4AAQSkZJRg==')`,
    );
    await merge(await mintToken());
    const profile = await db.query<{ preferred_name: string; avatar_data: string }>(
      `select preferred_name, avatar_data from public.profiles where user_id = $1`,
      [ACCOUNT],
    );
    assert.deepStrictEqual(profile.rows, [
      { preferred_name: 'Mason', avatar_data: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' },
    ]);
  });

  it('moves a collection’s icon and colour', async () => {
    await db.exec(`update public.collections set icon = 'coffee', color = 'green' where id = '${G_LATER}'`);
    await merge(await mintToken());
    const rows = await db.query<{ icon: string; color: string }>(
      `select icon, color from public.collections where user_id = $1 and name = 'Later'`,
      [ACCOUNT],
    );
    assert.deepStrictEqual(rows.rows, [{ icon: 'coffee', color: 'green' }]);
  });
});

describe('merge_guest playback positions', () => {
  const positions = async (user: string) =>
    (
      await db.query<{ item_id: number; position_s: number }>(
        'select item_id::int, position_s from public.playback_state where user_id = $1 order by item_id',
        [user],
      )
    ).rows;

  beforeEach(async () => {
    await db.exec(`
      insert into public.items (id, feed_id, item_key, first_seen_at, sort_at) overriding system value values
        (1, '${FEED_A}', 'x', now(), now()), (2, '${FEED_A}', 'y', now(), now()), (3, '${FEED_A}', 'z', now(), now());
    `);
  });

  it('moves guest-only positions and keeps the newer side on overlap', async () => {
    await db.exec(`
      insert into public.playback_state (user_id, item_id, position_s, updated_at) values
        ('${GUEST}', 1, 100, '2026-11-20T10:00:00Z'),
        ('${GUEST}', 2, 200, '2026-11-20T12:00:00Z'),
        ('${ACCOUNT}', 2, 50, '2026-11-20T11:00:00Z'),
        ('${GUEST}', 3, 300, '2026-11-20T08:00:00Z'),
        ('${ACCOUNT}', 3, 30, '2026-11-20T09:00:00Z');
    `);
    await merge(await mintToken());
    assert.deepStrictEqual(await positions(ACCOUNT), [
      { item_id: 1, position_s: 100 },
      { item_id: 2, position_s: 200 },
      { item_id: 3, position_s: 30 },
    ]);
    assert.deepStrictEqual(await positions(GUEST), []);
  });

  it('remaps positions on a deduplicated private feed by item_key', async () => {
    const guestFeed = 'c0000000-0000-0000-0000-00000000000c';
    const accountFeed = 'd0000000-0000-0000-0000-00000000000d';
    await db.exec(`
      insert into public.feeds (id, url, title, owner_id) values
        ('${guestFeed}', 'https://private.test/feed?token=1', 'P', '${GUEST}'),
        ('${accountFeed}', 'https://private.test/feed?token=1', 'P', '${ACCOUNT}');
      insert into public.items (id, feed_id, item_key, first_seen_at, sort_at) overriding system value values
        (20, '${guestFeed}', 'ep', now(), now()), (21, '${accountFeed}', 'ep', now(), now());
      insert into public.playback_state (user_id, item_id, position_s) values ('${GUEST}', 20, 600);
    `);
    await merge(await mintToken());
    assert.deepStrictEqual(await positions(ACCOUNT), [{ item_id: 21, position_s: 600 }]);
    assert.strictEqual((await db.query('select 1 from public.items where id = 20')).rows.length, 0);
    assert.deepStrictEqual(await positions(GUEST), []);
  });
});

describe('merge_guest reading position, preferences and imports', () => {
  const position = async (user: string, timeline: string) =>
    (
      await db.query<{ top_item_id: number }>(
        'select top_item_id from public.reading_state where user_id = $1 and timeline = $2',
        [user, timeline],
      )
    ).rows[0]?.top_item_id;

  it('keeps the further-forward position per timeline', async () => {
    await db.exec(`
      insert into public.reading_state (user_id, timeline, top_sort_at, top_item_id) values
        ('${GUEST}', 'feed', '2026-11-20T12:00:00Z', 9),
        ('${ACCOUNT}', 'feed', '2026-11-20T10:00:00Z', 5),
        ('${GUEST}', 'page:${FEED_A}', '2026-11-20T08:00:00Z', 3),
        ('${ACCOUNT}', 'page:${FEED_A}', '2026-11-20T09:00:00Z', 4);
    `);
    await merge(await mintToken());
    assert.strictEqual(await position(ACCOUNT, 'feed'), 9);
    assert.strictEqual(await position(ACCOUNT, `page:${FEED_A}`), 4);
  });

  it('keeps the account’s preferences, or takes the guest’s when it has none', async () => {
    await db.exec(
      `insert into public.preferences (user_id, theme, bold, customize, margins, justify) values ('${GUEST}', 'paper', true, true, 4, true)`,
    );
    await merge(await mintToken());
    const first = await db.query(
      'select theme, bold, customize, margins, justify from public.preferences where user_id = $1',
      [ACCOUNT],
    );
    assert.deepStrictEqual(first.rows, [{ theme: 'paper', bold: true, customize: true, margins: 4, justify: true }]);
  });

  it('does not overwrite an account’s own preferences', async () => {
    await db.exec(`
      insert into public.preferences (user_id, theme, show_shorts) values ('${GUEST}', 'paper', true), ('${ACCOUNT}', 'quiet', false);
    `);
    await merge(await mintToken());
    const rows = await db.query<{ theme: string }>(
      'select theme, show_shorts from public.preferences where user_id = $1',
      [ACCOUNT],
    );
    assert.deepStrictEqual(rows.rows, [{ theme: 'quiet', show_shorts: false }]);
  });

  it('carries the guest’s show_shorts to an account with no preferences', async () => {
    await db.exec(`insert into public.preferences (user_id, show_shorts) values ('${GUEST}', true)`);
    await merge(await mintToken());
    const rows = await db.query('select show_shorts from public.preferences where user_id = $1', [ACCOUNT]);
    assert.deepStrictEqual(rows.rows, [{ show_shorts: true }]);
  });

  it('moves queued imports to the account', async () => {
    await db.exec(`insert into private.import_queue (user_id, url) values ('${GUEST}', 'https://new.test/')`);
    await merge(await mintToken());
    const rows = await db.query<{ user_id: string }>('select user_id from private.import_queue');
    assert.deepStrictEqual(rows.rows, [{ user_id: ACCOUNT }]);
  });
});

describe('store_apple_refresh_token', () => {
  it('replaces the stored secret for a user', async () => {
    await as(db, { role: 'service_role' }, async () => {
      await db.query(`select public.store_apple_refresh_token($1, 'one')`, [ACCOUNT]);
      await db.query(`select public.store_apple_refresh_token($1, 'two')`, [ACCOUNT]);
    });
    const rows = await db.query<{ secret: string }>('select secret from vault.secrets');
    assert.deepStrictEqual(rows.rows, [{ secret: 'two' }]);
  });

  it('reads the stored secret back, or null', async () => {
    await as(db, { role: 'service_role' }, async () => {
      await db.query(`select public.store_apple_refresh_token($1, 'one')`, [ACCOUNT]);
      const hit = await db.query<{ t: string | null }>(`select public.read_apple_refresh_token($1) as t`, [ACCOUNT]);
      const miss = await db.query<{ t: string | null }>(`select public.read_apple_refresh_token($1) as t`, [GUEST]);
      assert.strictEqual(hit.rows[0]?.t, 'one');
      assert.strictEqual(miss.rows[0]?.t, null);
    });
  });
});
