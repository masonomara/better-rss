import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ClassifyRequest, ClassifyResponse } from '@better-rss/core/topics.ts';
import type { Classify } from '@better-rss/server/classify.ts';
import { tagBatch } from '@better-rss/server/tagger.ts';
import { createDb, resetData } from './db/harness.ts';
import { pgliteTaggerStore } from './db/pglite-store.ts';

const feedId = (n: number) => `00000000-0000-0000-0002-${String(n).padStart(12, '0')}`;

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  for (let n = 1; n <= 3; n++) {
    await db.exec(`insert into public.feeds (id, url, title, last_success_at, created_at)
      values ('${feedId(n)}', 'https://f${n}.test/feed', 'Feed ${n}', now(), now() + interval '${n} seconds')`);
  }
});

const answer = (topics: { name: string; weight: number }[], over: Partial<ClassifyResponse> = {}): ClassifyResponse => ({
  guard: { safe: true, categories: [] },
  tagger: { spam: false, topics },
  model: 'test-model',
  ...over,
});

const run = (classify: Classify, limit = 10) => tagBatch(pgliteTaggerStore(db), classify, limit);

const reviews = async () =>
  (await db.query<{ feed_id: string; safety: string; categories: string[]; model: string }>('select feed_id, safety, categories, model from private.feed_reviews order by feed_id')).rows;

describe('tagBatch', () => {
  it('offers a topic proposed for one feed to the next', async () => {
    const seen: string[][] = [];
    const report = await run(async (request: ClassifyRequest) => {
      seen.push(request.existing);
      return answer([{ name: 'Space', weight: 0.9 }]);
    });
    expect(report).toEqual({ claimed: 3, tagged: 3, flagged: 0, failed: 0 });
    expect(seen).toEqual([[], ['Space'], ['Space']]);
    expect((await db.query('select * from public.topics')).rows).toHaveLength(1);
  });

  it('records the model and marks every feed tagged', async () => {
    await run(async () => answer([]));
    expect((await reviews()).map((row) => row.model)).toEqual(['test-model', 'test-model', 'test-model']);
    const tagged = await db.query('select 1 from public.feeds where tagged_at is not null');
    expect(tagged.rows).toHaveLength(3);
  });

  it('records an unsafe verdict with its guard categories and keeps the topics', async () => {
    const report = await run(async (request) =>
      request.feed.title === 'Feed 1' ? answer([{ name: 'Crime', weight: 0.8 }], { guard: { safe: false, categories: ['S1', 'S9'] } }) : answer([]),
    );
    expect(report).toMatchObject({ tagged: 2, flagged: 1 });
    expect((await reviews())[0]).toMatchObject({ feed_id: feedId(1), safety: 'unsafe', categories: ['S1', 'S9'] });
    const topics = await db.query<{ slug: string }>(`select t.slug from public.feed_topics ft join public.topics t on t.id = ft.topic_id where ft.feed_id = '${feedId(1)}'`);
    expect(topics.rows).toEqual([{ slug: 'crime' }]);
  });

  it('records a spam flag', async () => {
    await run(async () => answer([], { tagger: { spam: true, topics: [] } }), 1);
    expect(await reviews()).toEqual([{ feed_id: feedId(1), safety: 'spam', categories: [], model: 'test-model' }]);
  });

  it('keeps going when one classification fails and leaves that feed claimable after fifteen minutes', async () => {
    const report = await run(async (request) => {
      if (request.feed.title === 'Feed 2') throw new Error('classify answered 502');
      return answer([]);
    });
    expect(report).toEqual({ claimed: 3, tagged: 2, flagged: 0, failed: 1 });
    expect((await reviews()).map((row) => row.feed_id)).toEqual([feedId(1), feedId(3)]);
    expect((await run(async () => answer([]))).claimed).toBe(0);
    await db.exec(`update public.feeds set tag_claimed_at = now() - interval '16 minutes' where id = '${feedId(2)}'`);
    expect(await run(async () => answer([]))).toMatchObject({ claimed: 1, tagged: 1 });
  });

  it('claims at most the limit and passes the claimed feed’s details', async () => {
    const requests: ClassifyRequest[] = [];
    await db.exec(`insert into public.items (feed_id, item_key, title, first_seen_at, sort_at) values ('${feedId(1)}', 'k', 'Hello', now(), now())`);
    await db.exec(`update public.feeds set categories = array['Science'] where id = '${feedId(1)}'`);
    const report = await run(async (request) => {
      requests.push(request);
      return answer([]);
    }, 1);
    expect(report.claimed).toBe(1);
    expect(requests[0]?.feed).toMatchObject({ title: 'Feed 1', site_host: 'f1.test', kind: 'article', categories: ['Science'], item_titles: ['Hello'] });
  });

  it('replaces a feed’s AI topics on a re-run and keeps the admin rows', async () => {
    await run(async () => answer([{ name: 'Space', weight: 0.9 }]), 1);
    await db.exec(`insert into public.topics (slug, name, created_by) values ('film', 'Film', 'admin')`);
    await db.exec(`insert into public.feed_topics (feed_id, topic_id, source, weight) select '${feedId(1)}', id, 'admin', 1 from public.topics where slug = 'film'`);
    await db.exec(`update public.feeds set tagged_at = null where id = '${feedId(1)}'`);
    await run(async () => answer([{ name: 'Climate', weight: 0.7 }]), 1);
    const rows = await db.query<{ slug: string; source: string }>(
      `select t.slug, ft.source from public.feed_topics ft join public.topics t on t.id = ft.topic_id where ft.feed_id = '${feedId(1)}' order by t.slug`,
    );
    expect(rows.rows).toEqual([
      { slug: 'climate', source: 'ai' },
      { slug: 'film', source: 'admin' },
    ]);
  });

  it('does nothing when no feed is waiting', async () => {
    await db.exec(`update public.feeds set tagged_at = now()`);
    expect(await run(async () => answer([]))).toEqual({ claimed: 0, tagged: 0, flagged: 0, failed: 0 });
  });
});
