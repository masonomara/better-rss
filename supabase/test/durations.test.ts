import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { durationStore } from '../../packages/feeds/src/durations.ts';
import { createDb, feedId, resetData } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const db = await createDb();
// The worker's own store, so this test covers its calls too.
const store = durationStore(pgliteRpc(db));

beforeEach(async () => {
  await resetData(db);
});

describe('videos_missing_duration and record_durations', () => {
  it('lists recent video items without a duration and fills them once', async () => {
    await db.exec(`
      insert into public.feeds (id, url, title, kind) values
        ('${feedId(1)}', 'https://www.youtube.com/feeds/videos.xml?channel_id=x', 'Tube', 'video'),
        ('${feedId(2)}', 'https://www.example.com/feed', 'Example', 'article');
      insert into public.items (feed_id, item_key, url, title, first_seen_at, sort_at) values
        ('${feedId(1)}', 'v1', 'https://www.youtube.com/watch?v=a', 'A', now(), now()),
        ('${feedId(1)}', 'v2', 'https://www.youtube.com/watch?v=b', 'B', now() - interval '8 days', now()),
        ('${feedId(2)}', 'a1', 'https://www.example.com/a', 'Article', now(), now());
    `);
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
