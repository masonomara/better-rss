import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createDb, feedId, maker, resetData, signedIn, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const USER = userId(1);
const user = signedIn(USER);
const topicId = (n: number) => `10000000-0000-0000-0000-00000000000${n}`;

const db = await createDb();
const make = maker(db);

const suggestions = async () => (await pgliteRpc(db, user)('inline_suggestions', { p_limit: 3 })).map((row) => row.id);

beforeEach(async () => {
  await resetData(db);
  await make.user({ id: USER });
  for (let n = 1; n <= 8; n++) await make.feed({ id: feedId(n), title: `F${n}`, explore_override: true });
  await make.row(
    'topics',
    { id: topicId(1), slug: 'tech', name: 'Tech', status: 'active', created_by: 'admin' },
    { id: topicId(2), slug: 'food', name: 'Food', status: 'active', created_by: 'admin' },
  );
  await make.row(
    'feed_topics',
    ...[
      [1, 1],
      [2, 1],
      [3, 2],
      [4, 2],
    ].map(([feed, topic]) => ({
      feed_id: feedId(feed!),
      topic_id: topicId(topic!),
      source: 'admin' as const,
      weight: 1,
    })),
  );
});

describe('inline_suggestions', () => {
  it('returns one unfollowed feed per visible topic', async () => {
    const ids = await suggestions();
    assert.strictEqual(ids.length, 2);
    assert.strictEqual(new Set(ids).size, 2);
  });

  it('skips followed feeds and stops at three follows', async () => {
    await make.follow(USER, feedId(1));
    assert.ok(!(await suggestions()).includes(feedId(1)));
    await make.follow(USER, feedId(6), feedId(7));
    assert.deepStrictEqual(await suggestions(), []);
  });

  it('ignores another user’s follows when computing suggestions', async () => {
    const OTHER = userId(2);
    await make.user({ id: OTHER });
    await make.follow(OTHER, feedId(1), feedId(2), feedId(3));
    const ids = await suggestions();
    assert.strictEqual(ids.length, 2);
  });
});
