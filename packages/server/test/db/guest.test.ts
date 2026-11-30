import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, rejection, resetData, type Actor } from './harness.ts';

const GUEST = '11111111-1111-1111-1111-111111111111';
const ACCOUNT = '22222222-2222-2222-2222-222222222222';
const FEED_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FEED_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const guest: Actor = { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } };
const account: Actor = { role: 'authenticated', claims: { sub: ACCOUNT, is_anonymous: false } };

let db: PGlite;

const mintToken = async () => {
  const result = await as(db, guest, () => db.query<{ create_merge_token: string }>('select public.create_merge_token()'));
  const token = result.rows[0]?.create_merge_token;
  if (!token) throw new Error('no token');
  return token;
};

const merge = (token: string) =>
  as(db, account, () => db.query<{ merge_guest: { moved: number } }>('select public.merge_guest($1)', [token]));

const followsOf = async (user: string) => {
  const result = await db.query<{ feed_id: string }>('select feed_id from public.follows where user_id = $1 order by feed_id', [user]);
  return result.rows.map((r) => r.feed_id);
};

beforeAll(async () => {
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
    expect(result.rows[0]?.merge_guest.moved).toBe(1);
    expect(await followsOf(ACCOUNT)).toEqual([FEED_A, FEED_B]);
    expect(await followsOf(GUEST)).toEqual([]);
    const users = await db.query<{ id: string }>('select id from auth.users where id = $1', [GUEST]);
    expect(users.rows).toHaveLength(0);
  });

  it('is single-use', async () => {
    const token = await mintToken();
    await merge(token);
    expect((await rejection(merge(token))).code).toBe('22023');
  });

  it('rejects an expired token', async () => {
    const token = await mintToken();
    await db.exec(`update private.merge_tokens set expires_at = now() - interval '1 second'`);
    expect((await rejection(merge(token))).code).toBe('22023');
    expect(await followsOf(GUEST)).toHaveLength(2);
  });

  it('rejects a made-up token and leaves the guest alone', async () => {
    expect((await rejection(merge('99999999-9999-9999-9999-999999999999'))).code).toBe('22023');
    expect(await followsOf(GUEST)).toHaveLength(2);
  });

  it('refuses anonymous callers', async () => {
    const token = await mintToken();
    const result = await rejection(as(db, guest, () => db.query('select public.merge_guest($1)', [token])));
    expect(result.code).toBe('42501');
  });

  it('is a no-op when merging into yourself', async () => {
    const result = await as(db, guest, () => db.query<{ create_merge_token: string }>('select public.create_merge_token()'));
    await db.exec(`update private.merge_tokens set guest_id = '${ACCOUNT}'`);
    const token = result.rows[0]?.create_merge_token ?? '';
    const merged = await merge(token);
    expect(merged.rows[0]?.merge_guest.moved).toBe(0);
    expect(await followsOf(ACCOUNT)).toEqual([FEED_B]);
  });

  it('does not delete a non-anonymous user even with a forged token row', async () => {
    const other = '33333333-3333-3333-3333-333333333333';
    await db.exec(`insert into auth.users (id, email, is_anonymous) values ('${other}', 'c@test.dev', false)`);
    const token = '44444444-4444-4444-4444-444444444444';
    await db.exec(`insert into private.merge_tokens (token, guest_id) values ('${token}', '${other}')`);
    await merge(token);
    const users = await db.query<{ id: string }>('select id from auth.users where id = $1', [other]);
    expect(users.rows).toHaveLength(1);
  });
});

describe('create_merge_token', () => {
  it('refuses permanent users', async () => {
    const result = await rejection(as(db, account, () => db.query('select public.create_merge_token()')));
    expect(result.code).toBe('42501');
  });

  it('keeps one live token per guest and sweeps expired ones', async () => {
    await mintToken();
    await mintToken();
    const rows = await db.query<{ n: number }>('select count(*)::int as n from private.merge_tokens');
    expect(rows.rows[0]?.n).toBe(1);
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
    const result = await db.query<{ item_id: number }>(`select item_id from public.${table} where user_id = $1 order by item_id`, [user]);
    return result.rows.map((row) => row.item_id);
  };

  it('moves bookmarks and likes, skips duplicates and counts them in moved', async () => {
    const result = await merge(await mintToken());
    expect(await itemsOf('bookmarks', ACCOUNT)).toEqual([1, 2]);
    expect(await itemsOf('likes', ACCOUNT)).toEqual([1]);
    expect(result.rows[0]?.merge_guest.moved).toBe(2);
  });

  it('leaves nothing behind for the deleted guest', async () => {
    await merge(await mintToken());
    expect(await itemsOf('bookmarks', GUEST)).toEqual([]);
    expect(await itemsOf('likes', GUEST)).toEqual([]);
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
    (await db.query<{ name: string }>(`select name from public.${table} where user_id = $1 order by lower(name)`, [user])).rows.map((row) => row.name);

  const placeOf = async (item: number, user: string) => {
    const result = await db.query<{ name: string | null }>(
      `select c.name from public.bookmarks b left join public.collections c on c.id = b.collection_id where b.user_id = $1 and b.item_id = $2`,
      [user, item],
    );
    return result.rows[0]?.name;
  };

  it('joins tags and collections with the same name, keeping the account’s copy', async () => {
    await merge(await mintToken());
    expect(await names('tags', ACCOUNT)).toEqual(['Art', 'news']);
    expect(await names('collections', ACCOUNT)).toEqual(['Later', 'recipes']);
  });

  it('moves feed tags onto the account’s tags', async () => {
    await merge(await mintToken());
    const rows = await db.query<{ feed_id: string; name: string }>(
      `select ft.feed_id, t.name from public.feed_tags ft join public.tags t on t.id = ft.tag_id where ft.user_id = $1 order by t.name`,
      [ACCOUNT],
    );
    expect(rows.rows).toEqual([
      { feed_id: FEED_B, name: 'Art' },
      { feed_id: FEED_A, name: 'news' },
    ]);
    const ids = await db.query<{ id: string }>(`select id from public.tags where user_id = $1 and lower(name) = 'news'`, [ACCOUNT]);
    expect(ids.rows).toEqual([{ id: A_NEWS }]);
  });

  it('moves bookmarks into the matching collection and keeps the account’s place for a shared article', async () => {
    await merge(await mintToken());
    expect(await placeOf(1, ACCOUNT)).toBe('recipes');
    expect(await placeOf(2, ACCOUNT)).toBe('Later');
    expect(await placeOf(3, ACCOUNT)).toBe('recipes');
  });

  it('leaves nothing behind for the guest', async () => {
    await merge(await mintToken());
    for (const table of ['tags', 'feed_tags', 'collections', 'bookmarks']) {
      const rows = await db.query(`select 1 from public.${table} where user_id = $1`, [GUEST]);
      expect(rows.rows).toHaveLength(0);
    }
  });

  it('keeps the account’s profile', async () => {
    await db.exec(`insert into public.profiles (user_id, username, nickname) values ('${ACCOUNT}', 'mason', 'Mason')`);
    await merge(await mintToken());
    const profile = await db.query<{ username: string }>(`select username from public.profiles where user_id = $1`, [ACCOUNT]);
    expect(profile.rows).toEqual([{ username: 'mason' }]);
  });

  it('moves a collection’s icon and colour', async () => {
    await db.exec(`update public.collections set icon = 'coffee', color = 'green' where id = '${G_LATER}'`);
    await merge(await mintToken());
    const rows = await db.query<{ icon: string; color: string }>(
      `select icon, color from public.collections where user_id = $1 and name = 'Later'`,
      [ACCOUNT],
    );
    expect(rows.rows).toEqual([{ icon: 'coffee', color: 'green' }]);
  });
});

describe('merge_guest reading position, preferences and imports', () => {
  const position = async (user: string, timeline: string) =>
    (
      await db.query<{ top_item_id: number }>('select top_item_id from public.reading_state where user_id = $1 and timeline = $2', [
        user,
        timeline,
      ])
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
    expect(await position(ACCOUNT, 'feed')).toBe(9);
    expect(await position(ACCOUNT, `page:${FEED_A}`)).toBe(4);
  });

  it('keeps the account’s preferences, or takes the guest’s when it has none', async () => {
    await db.exec(`insert into public.preferences (user_id, theme, bold, customize, margins, justify) values ('${GUEST}', 'paper', true, true, 4, true)`);
    await merge(await mintToken());
    const first = await db.query('select theme, bold, customize, margins, justify from public.preferences where user_id = $1', [ACCOUNT]);
    expect(first.rows).toEqual([{ theme: 'paper', bold: true, customize: true, margins: 4, justify: true }]);
  });

  it('does not overwrite an account’s own preferences', async () => {
    await db.exec(`
      insert into public.preferences (user_id, theme) values ('${GUEST}', 'paper'), ('${ACCOUNT}', 'quiet');
    `);
    await merge(await mintToken());
    const rows = await db.query<{ theme: string }>('select theme from public.preferences where user_id = $1', [ACCOUNT]);
    expect(rows.rows).toEqual([{ theme: 'quiet' }]);
  });

  it('moves queued imports to the account', async () => {
    await db.exec(`insert into private.import_queue (user_id, url) values ('${GUEST}', 'https://new.test/')`);
    await merge(await mintToken());
    const rows = await db.query<{ user_id: string }>('select user_id from private.import_queue');
    expect(rows.rows).toEqual([{ user_id: ACCOUNT }]);
  });
});

describe('store_apple_refresh_token', () => {
  it('replaces the stored secret for a user', async () => {
    await as(db, { role: 'service_role' }, async () => {
      await db.query(`select public.store_apple_refresh_token($1, 'one')`, [ACCOUNT]);
      await db.query(`select public.store_apple_refresh_token($1, 'two')`, [ACCOUNT]);
    });
    const rows = await db.query<{ secret: string }>('select secret from vault.secrets');
    expect(rows.rows).toEqual([{ secret: 'two' }]);
  });

  it('reads the stored secret back, or null', async () => {
    await as(db, { role: 'service_role' }, async () => {
      await db.query(`select public.store_apple_refresh_token($1, 'one')`, [ACCOUNT]);
      const hit = await db.query<{ t: string | null }>(`select public.read_apple_refresh_token($1) as t`, [ACCOUNT]);
      const miss = await db.query<{ t: string | null }>(`select public.read_apple_refresh_token($1) as t`, [GUEST]);
      expect(hit.rows[0]?.t).toBe('one');
      expect(miss.rows[0]?.t).toBeNull();
    });
  });
});
