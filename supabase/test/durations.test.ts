import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDb, feedId, resetData, SERVICE } from './harness.ts';

let db: PGlite;

before(async () => {
  db = await createDb();
});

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
    const missing = await as(db, SERVICE, () =>
      db.query<{ id: number; url: string }>('select id, url from public.videos_missing_duration(50)'),
    );
    assert.deepStrictEqual(
      missing.rows.map((row) => row.url),
      ['https://www.youtube.com/watch?v=a'],
    );
    const id = missing.rows[0]?.id ?? 0;
    await as(db, SERVICE, () =>
      db.query('select public.record_durations($1)', [JSON.stringify([{ id, duration_s: 253 }])]),
    );
    await as(db, SERVICE, () =>
      db.query('select public.record_durations($1)', [JSON.stringify([{ id, duration_s: 9 }])]),
    );
    const row = await db.query<{ duration_s: number }>('select duration_s from public.items where id = $1', [id]);
    assert.deepStrictEqual(row.rows, [{ duration_s: 253 }]);
  });
});
