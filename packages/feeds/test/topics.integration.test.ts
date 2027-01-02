import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { assignTopics, type Classify, type ClassifyRequest, topicStore } from '@better-rss/feeds/topics.ts';
import { createDb, feedId, maker, resetData } from '../../../supabase/test/harness.ts';
import { pgliteRpc } from '../../../supabase/test/pglite-rpc.ts';
import { classifyResponse } from './support.ts';

const db = await createDb();
const make = maker(db);

beforeEach(async () => {
  await resetData(db);
  for (let n = 1; n <= 3; n++) {
    // Created a second apart, so feeds are claimed in order.
    const now = Date.now();
    await make.feed({
      id: feedId(n),
      url: `https://f${n}.test/feed`,
      title: `Feed ${n}`,
      last_success_at: new Date(now).toISOString(),
      created_at: new Date(now + n * 1000).toISOString(),
    });
  }
});

const run = (classify: Classify, limit = 10) => assignTopics({ store: topicStore(pgliteRpc(db)), classify, limit });

const reviews = async () =>
  (
    await db.query<{ feed_id: string; safety: string; categories: string[]; model: string }>(
      'select feed_id, safety, categories, model from private.feed_reviews order by feed_id',
    )
  ).rows;

describe('assignTopics', () => {
  it('offers a topic proposed for one feed to the next', async () => {
    const seen: string[][] = [];
    const report = await run(async (request: ClassifyRequest) => {
      seen.push(request.existing);
      return classifyResponse([{ name: 'Space', weight: 0.9 }]);
    });
    assert.deepStrictEqual(report, { claimed: 3, tagged: 3, flagged: 0, failed: 0 });
    assert.deepStrictEqual(seen, [[], ['Space'], ['Space']]);
    assert.strictEqual((await db.query('select * from public.topics')).rows.length, 1);
  });

  it('records an unsafe verdict with its guard categories and keeps the topics', async () => {
    const report = await run(async (request) =>
      request.feed.title === 'Feed 1'
        ? classifyResponse([{ name: 'Crime', weight: 0.8 }], { guard: { safe: false, categories: ['S1', 'S9'] } })
        : classifyResponse([]),
    );
    assert.partialDeepStrictEqual(report, { tagged: 2, flagged: 1 });
    assert.partialDeepStrictEqual((await reviews())[0], {
      feed_id: feedId(1),
      safety: 'unsafe',
      categories: ['S1', 'S9'],
    });
    const topics = await db.query<{ slug: string }>(
      `select t.slug from public.feed_topics ft join public.topics t on t.id = ft.topic_id where ft.feed_id = '${feedId(1)}'`,
    );
    assert.deepStrictEqual(topics.rows, [{ slug: 'crime' }]);
  });

  it('keeps going when one classification fails and leaves that feed claimable after fifteen minutes', async () => {
    const report = await run(async (request) => {
      if (request.feed.title === 'Feed 2') throw new Error('classify answered 502');
      return classifyResponse([]);
    });
    assert.deepStrictEqual(report, { claimed: 3, tagged: 2, flagged: 0, failed: 1 });
    assert.deepStrictEqual(
      (await reviews()).map((row) => row.feed_id),
      [feedId(1), feedId(3)],
    );
    assert.strictEqual((await run(async () => classifyResponse([]))).claimed, 0);
    await db.exec(`update public.feeds set tag_claimed_at = now() - interval '16 minutes' where id = '${feedId(2)}'`);
    assert.partialDeepStrictEqual(await run(async () => classifyResponse([])), { claimed: 1, tagged: 1 });
  });

  it('claims at most the limit and passes the claimed feed’s details', async () => {
    const requests: ClassifyRequest[] = [];
    await make.item({ feed_id: feedId(1), item_key: 'k', title: 'Hello' });
    await db.exec(`update public.feeds set categories = array['Science'] where id = '${feedId(1)}'`);
    const report = await run(async (request) => {
      requests.push(request);
      return classifyResponse([]);
    }, 1);
    assert.strictEqual(report.claimed, 1);
    assert.partialDeepStrictEqual(requests[0]?.feed, {
      title: 'Feed 1',
      site_host: 'f1.test',
      kind: 'article',
      categories: ['Science'],
      item_titles: ['Hello'],
    });
  });

  it('does nothing when no feed is waiting', async () => {
    await db.exec(`update public.feeds set tagged_at = now()`);
    assert.deepStrictEqual(await run(async () => classifyResponse([])), {
      claimed: 0,
      tagged: 0,
      flagged: 0,
      failed: 0,
    });
  });
});
