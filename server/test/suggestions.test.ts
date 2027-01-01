import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, resetData } from './harness.ts';

const USER = '11111111-1111-1111-1111-111111111111';
const user: Actor = { role: 'authenticated', claims: { sub: USER, is_anonymous: true } };
const feedId = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const topicId = (n: number) => `10000000-0000-0000-0000-00000000000${n}`;

let db: PGlite;

const suggestions = async () =>
  (await as(db, user, () => db.query<{ id: string }>('select id from public.inline_suggestions(3)'))).rows.map(
    (row) => row.id,
  );

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`insert into auth.users (id, is_anonymous) values ('${USER}', true)`);
  for (let n = 1; n <= 8; n++) {
    await db.exec(
      `insert into public.feeds (id, url, title, explore_override) values ('${feedId(n)}', 'https://f${n}.test/feed', 'F${n}', true)`,
    );
  }
  await db.exec(`
    insert into public.topics (id, slug, name, status, created_by) values
      ('${topicId(1)}', 'tech', 'Tech', 'active', 'admin'),
      ('${topicId(2)}', 'food', 'Food', 'active', 'admin');
    insert into public.feed_topics (feed_id, topic_id, source, weight) values
      ('${feedId(1)}', '${topicId(1)}', 'admin', 1), ('${feedId(2)}', '${topicId(1)}', 'admin', 1),
      ('${feedId(3)}', '${topicId(2)}', 'admin', 1), ('${feedId(4)}', '${topicId(2)}', 'admin', 1);
  `);
});

describe('inline_suggestions', () => {
  it('returns one unfollowed feed per visible topic', async () => {
    const ids = await suggestions();
    assert.strictEqual(ids.length, 2);
    assert.strictEqual(new Set(ids).size, 2);
  });

  it('skips followed feeds and stops at three follows', async () => {
    await db.exec(`insert into public.follows (user_id, feed_id) values ('${USER}', '${feedId(1)}')`);
    assert.ok(!(await suggestions()).includes(feedId(1)));
    await db.exec(
      `insert into public.follows (user_id, feed_id) values ('${USER}', '${feedId(6)}'), ('${USER}', '${feedId(7)}')`,
    );
    assert.deepStrictEqual(await suggestions(), []);
  });

  it('ignores another user’s follows when computing suggestions', async () => {
    const OTHER = '22222222-2222-2222-2222-222222222222';
    await db.exec(`
      insert into auth.users (id, is_anonymous) values ('${OTHER}', true);
      insert into public.follows (user_id, feed_id) values
        ('${OTHER}', '${feedId(1)}'), ('${OTHER}', '${feedId(2)}'), ('${OTHER}', '${feedId(3)}');
    `);
    const ids = await suggestions();
    assert.strictEqual(ids.length, 2);
  });
});
