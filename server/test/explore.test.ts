import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, resetData } from './harness.ts';

const userId = (n: number) => `00000000-0000-0000-0001-${String(n).padStart(12, '0')}`;
const feedId = (n: number) => `00000000-0000-0000-0002-${String(n).padStart(12, '0')}`;

const viewer = (n: number, anonymous = false): Actor => ({
  role: 'authenticated',
  claims: { sub: userId(n), is_anonymous: anonymous },
});

let db: PGlite;

before(async () => {
  db = await createDb();
});

const addUsers = async (count: number, from = 1) => {
  for (let n = from; n < from + count; n++) {
    await db.query('insert into auth.users (id, is_anonymous) values ($1, false)', [userId(n)]);
  }
};

const addFeed = (n: number, title = `Feed ${n}`, extra = '') =>
  db.exec(
    `insert into public.feeds (id, url, title) values ('${feedId(n)}', 'https://f${n}.test/feed', '${title}')${extra}`,
  );

const follow = (user: number, feed: number) =>
  db.exec(`insert into public.follows (user_id, feed_id) values ('${userId(user)}', '${feedId(feed)}')`);

const review = (feed: number, safety: string) =>
  db.exec(`insert into private.feed_reviews (feed_id, safety, model) values ('${feedId(feed)}', '${safety}', 'test')`);

const gated = async () => {
  const result = await db.query<{ id: string }>('select id from private.explore_feeds order by id');
  return result.rows.map((row) => row.id);
};

const popular = (actor: Actor, limit = 20, offset = 0) =>
  as(db, actor, () => db.query<{ id: string }>('select id from public.explore_popular($1, $2)', [limit, offset])).then(
    (result) => result.rows.map((row) => row.id),
  );

beforeEach(async () => {
  await resetData(db);
  await addUsers(12);
});

describe('the explore gate', () => {
  it('shows a pinned feed with no followers and no review', async () => {
    await addFeed(1);
    await db.exec(`update public.feeds set explore_override = true`);
    assert.deepStrictEqual(await gated(), [feedId(1)]);
  });

  it('keeps a demoted feed out however many followers it has', async () => {
    await addFeed(1);
    await review(1, 'ok');
    for (let n = 1; n <= 10; n++) await follow(n, 1);
    await db.exec(`update public.feeds set explore_override = false`);
    assert.deepStrictEqual(await gated(), []);
  });

  it('needs an ok review and two followers when nothing is pinned', async () => {
    await addFeed(1);
    await review(1, 'ok');
    await follow(1, 1);
    assert.deepStrictEqual(await gated(), []);
    await follow(2, 1);
    assert.deepStrictEqual(await gated(), [feedId(1)]);
  });

  for (const safety of ['unsafe', 'spam']) {
    it(`hides a feed reviewed as ${safety}`, async () => {
      await addFeed(1);
      await review(1, safety);
      await follow(1, 1);
      await follow(2, 1);
      assert.deepStrictEqual(await gated(), []);
    });
  }

  it('hides a feed with no review yet', async () => {
    await addFeed(1);
    await follow(1, 1);
    await follow(2, 1);
    assert.deepStrictEqual(await gated(), []);
  });

  it('lets a pinned feed through whatever the review says', async () => {
    await addFeed(1);
    await review(1, 'unsafe');
    await db.exec(`update public.feeds set explore_override = true`);
    assert.deepStrictEqual(await gated(), [feedId(1)]);
  });

  it('never shows a gone or merged feed', async () => {
    await addFeed(1);
    await addFeed(2);
    await db.exec(`update public.feeds set explore_override = true`);
    await db.exec(`update public.feeds set health = 'gone' where id = '${feedId(1)}'`);
    await db.exec(`update public.feeds set merged_into = '${feedId(1)}' where id = '${feedId(2)}'`);
    assert.deepStrictEqual(await gated(), []);
  });
});

describe('who counts as a follower', () => {
  const addGuest = (n: number, age: string) =>
    db.exec(
      `insert into auth.users (id, is_anonymous, created_at) values ('${userId(n)}', true, now() - interval '${age}')`,
    );

  const followers = async () => {
    const result = await db.query<{ followers: number }>(
      `select followers from private.feed_followers where feed_id = '${feedId(1)}'`,
    );
    return result.rows[0]?.followers ?? 0;
  };

  beforeEach(async () => {
    await addFeed(1);
  });

  it('counts accounts at once', async () => {
    await follow(1, 1);
    assert.strictEqual(await followers(), 1);
  });

  it('ignores a guest younger than two days and counts one older', async () => {
    await addGuest(20, '1 day');
    await addGuest(21, '3 days');
    await follow(20, 1);
    assert.strictEqual(await followers(), 0);
    await follow(21, 1);
    assert.strictEqual(await followers(), 1);
  });

  it('lets old guests carry a feed through the gate with an account', async () => {
    await addGuest(21, '3 days');
    await review(1, 'ok');
    await follow(1, 1);
    await follow(21, 1);
    assert.deepStrictEqual(await gated(), [feedId(1)]);
  });
});

describe('explore_popular', () => {
  beforeEach(async () => {
    for (let n = 1; n <= 4; n++) await addFeed(n, `Feed ${String.fromCharCode(64 + n)}`);
    await db.exec(`update public.feeds set explore_override = true`);
    await follow(1, 2);
    await follow(2, 2);
    await follow(3, 2);
    await follow(1, 3);
    await follow(2, 3);
    await follow(1, 4);
  });

  it('orders by followers, then title', async () => {
    assert.deepStrictEqual(await popular(viewer(10)), [feedId(2), feedId(3), feedId(4), feedId(1)]);
  });

  it('hides feeds the caller follows', async () => {
    assert.deepStrictEqual(await popular(viewer(1)), [feedId(1)]);
  });

  it('pages without repeating or skipping', async () => {
    const first = await popular(viewer(10), 2, 0);
    const second = await popular(viewer(10), 2, 2);
    assert.deepStrictEqual([...first, ...second], [feedId(2), feedId(3), feedId(4), feedId(1)]);
  });

  it('caps a page at 50', async () => {
    for (let n = 5; n <= 60; n++) await addFeed(n);
    await db.exec(`update public.feeds set explore_override = true`);
    assert.strictEqual((await popular(viewer(10), 500)).length, 50);
  });
});

describe('explore_random', () => {
  const random = (actor: Actor, limit = 20) =>
    as(db, actor, () => db.query<{ id: string }>('select id from public.explore_random($1)', [limit])).then((result) =>
      result.rows.map((row) => row.id),
    );

  beforeEach(async () => {
    for (let n = 1; n <= 12; n++) await addFeed(n);
    await db.exec(`update public.feeds set explore_override = true`);
  });

  it('keeps one user’s order for the whole day', async () => {
    assert.deepStrictEqual(await random(viewer(10)), await random(viewer(10)));
  });

  it('gives different users different orders', async () => {
    assert.notDeepStrictEqual(await random(viewer(10)), await random(viewer(11)));
  });

  it('hides followed feeds and honors the limit', async () => {
    await follow(10, 1);
    const ids = await random(viewer(10), 5);
    assert.strictEqual(ids.length, 5);
    assert.ok(!ids.includes(feedId(1)));
  });
});
