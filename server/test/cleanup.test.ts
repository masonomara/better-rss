import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, resetData } from './harness.ts';

const userId = (n: number) => `00000000-0000-0000-0001-${String(n).padStart(12, '0')}`;
const FEED = '00000000-0000-0000-0002-000000000001';
const service: Actor = { role: 'service_role' };

let db: PGlite;

before(async () => {
  db = await createDb();
});

const addUser = (n: number, anonymous: boolean, age: string) =>
  db.exec(
    `insert into auth.users (id, is_anonymous, created_at) values ('${userId(n)}', ${anonymous}, now() - interval '${age}')`,
  );

const prune = () =>
  as(db, service, () => db.query<{ prune_guests: number }>('select public.prune_guests()')).then(
    (result) => result.rows[0]?.prune_guests,
  );
const remaining = async () =>
  (await db.query<{ id: string }>('select id from auth.users order by id')).rows.map((row) => row.id);

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into public.feeds (id, url, title) values ('${FEED}', 'https://a.test/feed', 'A');
    insert into public.items (id, feed_id, item_key, first_seen_at, sort_at) overriding system value
      values (1, '${FEED}', 'k', now(), now());
  `);
});

describe('prune_guests', () => {
  it('deletes an old guest with nothing in the library and no recent session', async () => {
    await addUser(1, true, '400 days');
    assert.strictEqual(await prune(), 1);
    assert.deepStrictEqual(await remaining(), []);
  });

  it('keeps a guest with a follow, a bookmark or a like', async () => {
    await addUser(1, true, '400 days');
    await addUser(2, true, '400 days');
    await addUser(3, true, '400 days');
    await db.exec(`
      insert into public.follows (user_id, feed_id) values ('${userId(1)}', '${FEED}');
      insert into public.bookmarks (user_id, item_id) values ('${userId(2)}', 1);
      insert into public.likes (user_id, item_id) values ('${userId(3)}', 1);
    `);
    assert.strictEqual(await prune(), 0);
    assert.deepStrictEqual(await remaining(), [userId(1), userId(2), userId(3)]);
  });

  it('keeps a guest who used the app in the last year', async () => {
    await addUser(1, true, '400 days');
    await db.exec(
      `insert into auth.sessions (user_id, updated_at) values ('${userId(1)}', now() - interval '30 days')`,
    );
    assert.strictEqual(await prune(), 0);
  });

  it('keeps a guest whose only activity is a refresh', async () => {
    await addUser(1, true, '400 days');
    await db.exec(
      `insert into auth.sessions (user_id, refreshed_at) values ('${userId(1)}', now() - interval '2 days')`,
    );
    assert.strictEqual(await prune(), 0);
  });

  it('deletes a guest whose sessions are all older than a year', async () => {
    await addUser(1, true, '800 days');
    await db.exec(
      `insert into auth.sessions (user_id, updated_at) values ('${userId(1)}', now() - interval '500 days')`,
    );
    assert.strictEqual(await prune(), 1);
  });

  it('keeps a guest younger than a year', async () => {
    await addUser(1, true, '300 days');
    assert.strictEqual(await prune(), 0);
  });

  it('never deletes an account', async () => {
    await addUser(1, false, '900 days');
    assert.strictEqual(await prune(), 0);
    assert.deepStrictEqual(await remaining(), [userId(1)]);
  });

  it('removes only the idle guests when several exist', async () => {
    await addUser(1, true, '400 days');
    await addUser(2, true, '400 days');
    await addUser(3, false, '400 days');
    await db.exec(`insert into public.follows (user_id, feed_id) values ('${userId(2)}', '${FEED}')`);
    assert.strictEqual(await prune(), 1);
    assert.deepStrictEqual(await remaining(), [userId(2), userId(3)]);
  });
});

describe('delete_apple_refresh_token', () => {
  it('removes only that user’s secret', async () => {
    await db.exec(
      `insert into vault.secrets (name, secret) values ('apple_refresh:${userId(1)}', 'a'), ('apple_refresh:${userId(2)}', 'b')`,
    );
    await as(db, service, () => db.query('select public.delete_apple_refresh_token($1)', [userId(1)]));
    const left = await db.query<{ name: string }>('select name from vault.secrets');
    assert.deepStrictEqual(left.rows, [{ name: `apple_refresh:${userId(2)}` }]);
  });
});
