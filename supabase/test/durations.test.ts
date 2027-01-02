import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { durationStore } from '../../packages/feeds/src/durations.ts';
import { createDb, feedId, maker, resetData } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const db = await createDb();
const make = maker(db);
// The worker's own store, so this test covers its calls too.
const store = durationStore(pgliteRpc(db));

beforeEach(async () => {
  await resetData(db);
});

describe('videos_missing_duration and record_durations', () => {
  it('lists recent video items without a duration and fills them once', async () => {
    const video = await make.feed({ id: feedId(1), title: 'Tube', kind: 'video' });
    const article = await make.feed({ id: feedId(2), title: 'Example', kind: 'article' });
    const now = new Date();
    const eightDaysAgo = new Date(now.getTime() - 8 * 86_400_000).toISOString();
    await make.item({ feed_id: video, item_key: 'v1', url: 'https://www.youtube.com/watch?v=a', title: 'A' });
    await make.item({
      feed_id: video,
      item_key: 'v2',
      url: 'https://www.youtube.com/watch?v=b',
      title: 'B',
      first_seen_at: eightDaysAgo,
      sort_at: now.toISOString(),
    });
    // An article, which has no duration to find.
    await make.item({ feed_id: article, item_key: 'a1', url: 'https://www.example.com/a', title: 'Article' });
    const missing = await store.missing(50);
    assert.deepStrictEqual(
      missing.map((row) => row.url),
      ['https://www.youtube.com/watch?v=a'],
    );
    const id = missing[0]?.id ?? 0;
    await store.record([{ id, duration_s: 253 }]);
    await store.record([{ id, duration_s: 9 }]);
    const row = await db.query<{ duration_s: number }>('select duration_s from public.items where id = $1', [id]);
    assert.deepStrictEqual(row.rows, [{ duration_s: 253 }]);
  });
});
