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
      insert into public.favorites (user_id, item_id) values ('${GUEST}', 1), ('${ACCOUNT}', 1);
    `);
  });

  const itemsOf = async (table: 'bookmarks' | 'favorites', user: string) => {
    const result = await db.query<{ item_id: number }>(`select item_id from public.${table} where user_id = $1 order by item_id`, [user]);
    return result.rows.map((row) => row.item_id);
  };

  it('moves bookmarks and favorites, skips duplicates and counts them in moved', async () => {
    const result = await merge(await mintToken());
    expect(await itemsOf('bookmarks', ACCOUNT)).toEqual([1, 2]);
    expect(await itemsOf('favorites', ACCOUNT)).toEqual([1]);
    expect(result.rows[0]?.merge_guest.moved).toBe(2);
  });

  it('leaves nothing behind for the deleted guest', async () => {
    await merge(await mintToken());
    expect(await itemsOf('bookmarks', GUEST)).toEqual([]);
    expect(await itemsOf('favorites', GUEST)).toEqual([]);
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
