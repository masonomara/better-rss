import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createDb, feedId, maker, resetData, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const FEED = feedId(1);

const db = await createDb();
const make = maker(db);
let ITEM = 0;

const addUser = (n: number, anonymous: boolean, days: number) =>
  make.user({
    id: userId(n),
    is_anonymous: anonymous,
    created_at: new Date(Date.now() - days * 86_400_000).toISOString(),
  });

const prune = () => pgliteRpc(db)('prune_guests');
const remaining = async () =>
  (await db.query<{ id: string }>('select id from auth.users order by id')).rows.map((row) => row.id);

beforeEach(async () => {
  await resetData(db);
  await make.feed({ id: FEED, title: 'A' });
  ITEM = await make.item({ feed_id: FEED, item_key: 'k' });
});

describe('prune_guests', () => {
  it('deletes an old guest with nothing in the library and no recent session', async () => {
    await addUser(1, true, 400);
    assert.strictEqual(await prune(), 1);
    assert.deepStrictEqual(await remaining(), []);
  });

  it('keeps a guest with a follow, a bookmark or a like', async () => {
    await addUser(1, true, 400);
    await addUser(2, true, 400);
    await addUser(3, true, 400);
    await make.follow(userId(1), FEED);
    await make.row('bookmarks', { user_id: userId(2), item_id: ITEM });
    await make.row('likes', { user_id: userId(3), item_id: ITEM });
    assert.strictEqual(await prune(), 0);
    assert.deepStrictEqual(await remaining(), [userId(1), userId(2), userId(3)]);
  });

  it('keeps a guest who used the app in the last year', async () => {
    await addUser(1, true, 400);
    await db.exec(
      `insert into auth.sessions (user_id, updated_at) values ('${userId(1)}', now() - interval '30 days')`,
    );
    assert.strictEqual(await prune(), 0);
  });

  it('keeps a guest whose only activity is a refresh', async () => {
    await addUser(1, true, 400);
    await db.exec(
      `insert into auth.sessions (user_id, refreshed_at) values ('${userId(1)}', now() - interval '2 days')`,
    );
    assert.strictEqual(await prune(), 0);
  });

  it('deletes a guest whose sessions are all older than a year', async () => {
    await addUser(1, true, 800);
    await db.exec(
      `insert into auth.sessions (user_id, updated_at) values ('${userId(1)}', now() - interval '500 days')`,
    );
    assert.strictEqual(await prune(), 1);
  });

  it('keeps a guest younger than a year', async () => {
    await addUser(1, true, 300);
    assert.strictEqual(await prune(), 0);
  });

  it('never deletes an account', async () => {
    await addUser(1, false, 900);
    assert.strictEqual(await prune(), 0);
    assert.deepStrictEqual(await remaining(), [userId(1)]);
  });

  it('removes only the idle guests when several exist', async () => {
    await addUser(1, true, 400);
    await addUser(2, true, 400);
    await addUser(3, false, 400);
    await make.follow(userId(2), FEED);
    assert.strictEqual(await prune(), 1);
    assert.deepStrictEqual(await remaining(), [userId(2), userId(3)]);
  });
});
