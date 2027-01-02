import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { countRows, createDb, feedId, maker, rejection, resetData, signedIn, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const GUEST = userId(1);
const ACCOUNT = userId(2);
const FEED_A = feedId(1);
const FEED_B = feedId(2);

const db = await createDb();
const make = maker(db);
const asGuest = pgliteRpc(db, signedIn(GUEST));
const asAccount = pgliteRpc(db, signedIn(ACCOUNT, false));

const mintToken = () => asGuest('create_merge_token');
const merge = async (token: string) => (await asAccount('merge_guest', { p_token: token })) as { moved: number };

const followsOf = async (user: string) => {
  const result = await db.query<{ feed_id: string }>(
    'select feed_id from public.follows where user_id = $1 order by feed_id',
    [user],
  );
  return result.rows.map((r) => r.feed_id);
};

beforeEach(async () => {
  await resetData(db);
  await make.user({ id: GUEST });
  await make.user({ id: ACCOUNT, email: 'b@test.dev' });
  await make.feed({ id: FEED_A, title: 'A' });
  await make.feed({ id: FEED_B, title: 'B' });
  await make.follow(GUEST, FEED_A, FEED_B);
  await make.follow(ACCOUNT, FEED_B);
});

describe('merge_guest', () => {
  it('moves follows, skips duplicates and deletes the guest', async () => {
    const result = await merge(await mintToken());
    assert.strictEqual(result.moved, 1);
    assert.deepStrictEqual(await followsOf(ACCOUNT), [FEED_A, FEED_B]);
    assert.deepStrictEqual(await followsOf(GUEST), []);
    assert.strictEqual(await countRows(db, 'select 1 from auth.users where id = $1', [GUEST]), 0);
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
    const result = await rejection(asGuest('merge_guest', { p_token: token }));
    assert.strictEqual(result.code, '42501');
  });

  it('is a no-op when merging into yourself', async () => {
    const token = await mintToken();
    await db.exec(`update private.merge_tokens set guest_id = '${ACCOUNT}'`);
    const merged = await merge(token);
    assert.strictEqual(merged.moved, 0);
    assert.deepStrictEqual(await followsOf(ACCOUNT), [FEED_B]);
  });

  it('does not delete a non-anonymous user even with a forged token row', async () => {
    const other = await make.user({ id: userId(3), email: 'c@test.dev' });
    const token = '44444444-4444-4444-4444-444444444444';
    await db.exec(`insert into private.merge_tokens (token, guest_id) values ('${token}', '${other}')`);
    await merge(token);
    assert.strictEqual(await countRows(db, 'select 1 from auth.users where id = $1', [other]), 1);
  });

  it('never touches or copies a third user’s rows across all merged tables', async () => {
    const other = await make.user({ id: userId(3), email: 'other@test.dev', is_anonymous: true });
    const otherTag = 'e1000000-0000-0000-0000-00000000000e';
    const otherCollection = 'f1000000-0000-0000-0000-00000000000f';
    const item = await make.item({ feed_id: FEED_A, item_key: 'other-item' });
    await make.follow(other, FEED_A);
    await make.row('tags', { id: otherTag, user_id: other, name: 'OtherTag' });
    await make.row('feed_tags', { user_id: other, feed_id: FEED_A, tag_id: otherTag });
    await make.row('collections', { id: otherCollection, user_id: other, name: 'OtherCol' });
    await make.row('bookmarks', { user_id: other, item_id: item, collection_id: otherCollection });
    await make.row('likes', { user_id: other, item_id: item });
    await make.row('reading_state', {
      user_id: other,
      timeline: 'feed',
      top_sort_at: '2026-12-01T00:00:00Z',
      top_item_id: item,
    });
    await make.row('preferences', { user_id: other, theme: 'calm' });
    await db.exec(`insert into private.import_queue (user_id, url) values ('${other}', 'https://other-import.test/')`);
    await make.row('playback_state', { user_id: other, item_id: item, position_s: 77 });

    await merge(await mintToken());

    // Per table: the filter that finds the third user's row, and the one that would spot a copy of it on the
    // account (null where the account legitimately has rows of its own).
    const tables: [table: string, theirs: string, copy: string | null][] = [
      ['public.follows', '', null],
      ['public.tags', `id = '${otherTag}'`, `name = 'OtherTag'`],
      ['public.feed_tags', '', ''],
      ['public.collections', `id = '${otherCollection}'`, `name = 'OtherCol'`],
      ['public.bookmarks', `item_id = ${item}`, `item_id = ${item}`],
      ['public.likes', `item_id = ${item}`, `item_id = ${item}`],
      ['public.reading_state', `top_item_id = ${item}`, `top_item_id = ${item}`],
      ['public.preferences', `theme = 'calm'`, ''],
      ['private.import_queue', '', ''],
      ['public.playback_state', '', ''],
    ];
    const rowsOf = (table: string, user: string, filter: string) =>
      countRows(db, `select 1 from ${table} where user_id = '${user}'${filter && ` and ${filter}`}`);
    for (const [table, theirs, copy] of tables) {
      assert.strictEqual(await rowsOf(table, other, theirs), 1, `${table} kept`);
      if (copy !== null) assert.strictEqual(await rowsOf(table, ACCOUNT, copy), 0, `${table} not copied`);
    }
  });
});

describe('create_merge_token', () => {
  it('refuses permanent users', async () => {
    const result = await rejection(asAccount('create_merge_token'));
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
  let x = 0;
  let y = 0;

  beforeEach(async () => {
    x = await make.item({ feed_id: FEED_A, item_key: 'x' });
    y = await make.item({ feed_id: FEED_A, item_key: 'y' });
    await make.row(
      'bookmarks',
      { user_id: GUEST, item_id: x },
      { user_id: GUEST, item_id: y },
      { user_id: ACCOUNT, item_id: y },
    );
    await make.row('likes', { user_id: GUEST, item_id: x }, { user_id: ACCOUNT, item_id: x });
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
    assert.deepStrictEqual(await itemsOf('bookmarks', ACCOUNT), [x, y]);
    assert.deepStrictEqual(await itemsOf('likes', ACCOUNT), [x]);
    assert.strictEqual(result.moved, 2);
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
  let x = 0;
  let y = 0;
  let z = 0;

  beforeEach(async () => {
    x = await make.item({ feed_id: FEED_A, item_key: 'x' });
    y = await make.item({ feed_id: FEED_A, item_key: 'y' });
    z = await make.item({ feed_id: FEED_A, item_key: 'z' });
    await make.row(
      'tags',
      { id: G_NEWS, user_id: GUEST, name: 'News' },
      { id: G_ART, user_id: GUEST, name: 'Art' },
      { id: A_NEWS, user_id: ACCOUNT, name: 'news' },
    );
    await make.row(
      'feed_tags',
      { user_id: GUEST, feed_id: FEED_A, tag_id: G_NEWS },
      { user_id: GUEST, feed_id: FEED_B, tag_id: G_ART },
    );
    await make.row(
      'collections',
      { id: G_RECIPES, user_id: GUEST, name: 'Recipes' },
      { id: G_LATER, user_id: GUEST, name: 'Later' },
      { id: A_RECIPES, user_id: ACCOUNT, name: 'recipes' },
    );
    await make.row(
      'bookmarks',
      { user_id: GUEST, item_id: x, collection_id: G_RECIPES },
      { user_id: GUEST, item_id: y, collection_id: G_LATER },
      { user_id: GUEST, item_id: z, collection_id: null },
      { user_id: ACCOUNT, item_id: z, collection_id: A_RECIPES },
    );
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
    assert.strictEqual(await placeOf(x, ACCOUNT), 'recipes');
    assert.strictEqual(await placeOf(y, ACCOUNT), 'Later');
    assert.strictEqual(await placeOf(z, ACCOUNT), 'recipes');
  });

  it('leaves nothing behind for the guest', async () => {
    await merge(await mintToken());
    for (const table of ['tags', 'feed_tags', 'collections', 'bookmarks']) {
      assert.strictEqual(await countRows(db, `select 1 from public.${table} where user_id = $1`, [GUEST]), 0);
    }
  });

  it('keeps the account’s profile', async () => {
    await make.row('profiles', {
      user_id: ACCOUNT,
      preferred_name: 'Mason',
      avatar_data: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    });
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

  it('moves guest-only positions and keeps the newer side on overlap', async () => {
    const x = await make.item({ feed_id: FEED_A, item_key: 'x' });
    const y = await make.item({ feed_id: FEED_A, item_key: 'y' });
    const z = await make.item({ feed_id: FEED_A, item_key: 'z' });
    await make.row(
      'playback_state',
      { user_id: GUEST, item_id: x, position_s: 100, updated_at: '2026-11-20T10:00:00Z' },
      { user_id: GUEST, item_id: y, position_s: 200, updated_at: '2026-11-20T12:00:00Z' },
      { user_id: ACCOUNT, item_id: y, position_s: 50, updated_at: '2026-11-20T11:00:00Z' },
      { user_id: GUEST, item_id: z, position_s: 300, updated_at: '2026-11-20T08:00:00Z' },
      { user_id: ACCOUNT, item_id: z, position_s: 30, updated_at: '2026-11-20T09:00:00Z' },
    );
    await merge(await mintToken());
    assert.deepStrictEqual(await positions(ACCOUNT), [
      { item_id: x, position_s: 100 },
      { item_id: y, position_s: 200 },
      { item_id: z, position_s: 30 },
    ]);
    assert.deepStrictEqual(await positions(GUEST), []);
  });

  it('remaps positions on a deduplicated private feed by item_key', async () => {
    const url = 'https://private.test/feed?token=1';
    const guestFeed = await make.feed({ id: feedId(3), url, title: 'P', owner_id: GUEST });
    const accountFeed = await make.feed({ id: feedId(4), url, title: 'P', owner_id: ACCOUNT });
    const guestItem = await make.item({ feed_id: guestFeed, item_key: 'ep' });
    const accountItem = await make.item({ feed_id: accountFeed, item_key: 'ep' });
    await make.row('playback_state', { user_id: GUEST, item_id: guestItem, position_s: 600 });
    await merge(await mintToken());
    assert.deepStrictEqual(await positions(ACCOUNT), [{ item_id: accountItem, position_s: 600 }]);
    assert.strictEqual(await countRows(db, 'select 1 from public.items where id = $1', [guestItem]), 0);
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
    await make.row(
      'reading_state',
      { user_id: GUEST, timeline: 'feed', top_sort_at: '2026-11-20T12:00:00Z', top_item_id: 9 },
      { user_id: ACCOUNT, timeline: 'feed', top_sort_at: '2026-11-20T10:00:00Z', top_item_id: 5 },
      { user_id: GUEST, timeline: `page:${FEED_A}`, top_sort_at: '2026-11-20T08:00:00Z', top_item_id: 3 },
      { user_id: ACCOUNT, timeline: `page:${FEED_A}`, top_sort_at: '2026-11-20T09:00:00Z', top_item_id: 4 },
    );
    await merge(await mintToken());
    assert.strictEqual(await position(ACCOUNT, 'feed'), 9);
    assert.strictEqual(await position(ACCOUNT, `page:${FEED_A}`), 4);
  });

  it('keeps the account’s preferences, or takes the guest’s when it has none', async () => {
    await make.row('preferences', {
      user_id: GUEST,
      theme: 'paper',
      bold: true,
      customize: true,
      margins: 4,
      justify: true,
    });
    await merge(await mintToken());
    const first = await db.query(
      'select theme, bold, customize, margins, justify from public.preferences where user_id = $1',
      [ACCOUNT],
    );
    assert.deepStrictEqual(first.rows, [{ theme: 'paper', bold: true, customize: true, margins: 4, justify: true }]);
  });

  it('does not overwrite an account’s own preferences', async () => {
    await make.row(
      'preferences',
      { user_id: GUEST, theme: 'paper', show_shorts: true },
      { user_id: ACCOUNT, theme: 'quiet', show_shorts: false },
    );
    await merge(await mintToken());
    const rows = await db.query<{ theme: string }>(
      'select theme, show_shorts from public.preferences where user_id = $1',
      [ACCOUNT],
    );
    assert.deepStrictEqual(rows.rows, [{ theme: 'quiet', show_shorts: false }]);
  });

  it('carries the guest’s show_shorts to an account with no preferences', async () => {
    await make.row('preferences', { user_id: GUEST, show_shorts: true });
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
