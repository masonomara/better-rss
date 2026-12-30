import type { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import { as, createDb, resetData, type Actor } from './harness.ts';

const feedId = (n: number) => `00000000-0000-0000-0002-${String(n).padStart(12, '0')}`;
const service: Actor = { role: 'service_role' };
const reader: Actor = { role: 'authenticated', claims: { sub: '00000000-0000-0000-0001-000000000001', is_anonymous: true } };

type Tagging = { safety: string; categories?: string[]; model: string; topics: { slug: string; name: string; weight: number }[] };

let db: PGlite;

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  for (let n = 1; n <= 5; n++) {
    await db.exec(`insert into public.feeds (id, url, title, last_success_at, created_at)
      values ('${feedId(n)}', 'https://f${n}.test/feed', 'Feed ${n}', now(), now() + interval '${n} seconds')`);
  }
});

const record = (feed: number, result: Tagging) =>
  as(db, service, () => db.query('select public.record_tagging($1, $2)', [feedId(feed), JSON.stringify(result)]));

const space = { slug: 'space', name: 'Space', weight: 0.9 };
const tagging = (...topics: Tagging['topics']): Tagging => ({ safety: 'ok', model: 'test-model', topics });

const pin = (n: number) => db.exec(`update public.feeds set explore_override = true where id = '${feedId(n)}'`);
const topicId = async (slug: string) => (await db.query<{ id: string }>('select id from public.topics where slug = $1', [slug])).rows[0]?.id;
const visible = async () => (await db.query<{ slug: string }>('select slug from private.visible_topics order by slug')).rows.map((row) => row.slug);
const aiRows = async (feed: number) =>
  (await db.query<{ slug: string; source: string; weight: number }>(
    `select t.slug, ft.source, ft.weight from public.feed_topics ft join public.topics t on t.id = ft.topic_id where ft.feed_id = $1 order by t.slug, ft.source`,
    [feedId(feed)],
  )).rows;

describe('record_tagging', () => {
  it('stores the review, proposes the topics and marks the feed tagged', async () => {
    await db.exec(`update public.feeds set tag_claimed_at = now()`);
    await record(1, { ...tagging(space), categories: ['S1'] });
    const review = await db.query<{ safety: string; categories: string[]; model: string }>(`select safety, categories, model from private.feed_reviews where feed_id = '${feedId(1)}'`);
    assert.deepStrictEqual(review.rows, [{ safety: 'ok', categories: ['S1'], model: 'test-model' }]);
    const topic = await db.query<{ status: string; created_by: string }>(`select status, created_by from public.topics where slug = 'space'`);
    assert.deepStrictEqual(topic.rows, [{ status: 'proposed', created_by: 'ai' }]);
    assert.deepStrictEqual(await aiRows(1), [{ slug: 'space', source: 'ai', weight: 0.9 }]);
    const feed = await db.query<{ tagged: boolean; claimed: boolean }>(`select tagged_at is not null as tagged, tag_claimed_at is not null as claimed from public.feeds where id = '${feedId(1)}'`);
    assert.deepStrictEqual(feed.rows, [{ tagged: true, claimed: false }]);
  });

  it('reuses a topic two feeds share', async () => {
    await record(1, tagging(space));
    await record(2, tagging({ ...space, weight: 0.4 }));
    assert.strictEqual((await db.query('select * from public.topics')).rows.length, 1);
  });

  it('replaces a feed’s AI rows on a re-run and leaves admin rows alone', async () => {
    await record(1, tagging(space, { slug: 'film', name: 'Film', weight: 0.5 }));
    await db.exec(`insert into public.feed_topics (feed_id, topic_id, source, weight)
      select '${feedId(1)}', id, 'admin', 1 from public.topics where slug = 'film'`);
    await record(1, tagging({ slug: 'climate', name: 'Climate', weight: 0.8 }));
    assert.deepStrictEqual(await aiRows(1), [
      { slug: 'climate', source: 'ai', weight: 0.8 },
      { slug: 'film', source: 'admin', weight: 1 },
    ]);
  });

  it('updates the review on a re-run', async () => {
    await record(1, tagging(space));
    await record(1, { ...tagging(space), safety: 'spam', model: 'other' });
    const review = await db.query<{ safety: string; model: string }>('select safety, model from private.feed_reviews');
    assert.deepStrictEqual(review.rows, [{ safety: 'spam', model: 'other' }]);
  });

  it('rejects a safety label outside the allowed set', async () => {
    await assert.rejects(record(1, { ...tagging(space), safety: 'refused' }), { code: '23514' });
  });

  it('rejects a weight outside 0 to 1', async () => {
    await assert.rejects(record(1, tagging({ ...space, weight: 1.5 })), { code: '23514' });
  });
});

describe('claim_untagged_feeds', () => {
  const claim = (limit = 10) =>
    as(db, service, () => db.query<{ id: string; item_titles: string[]; site_host: string | null }>('select id, item_titles, site_host from public.claim_untagged_feeds($1)', [limit]));

  it('claims untagged feeds with a successful fetch, oldest first', async () => {
    await db.exec(`update public.feeds set last_success_at = null where id = '${feedId(5)}'`);
    assert.deepStrictEqual((await claim()).rows.map((row) => row.id), [feedId(1), feedId(2), feedId(3), feedId(4)]);
  });

  it('puts pinned feeds first', async () => {
    await pin(4);
    assert.deepStrictEqual((await claim(2)).rows.map((row) => row.id), [feedId(4), feedId(1)]);
  });

  it('skips a claimed feed for fifteen minutes', async () => {
    assert.strictEqual((await claim()).rows.length, 5);
    assert.strictEqual((await claim()).rows.length, 0);
    await db.exec(`update public.feeds set tag_claimed_at = now() - interval '16 minutes' where id = '${feedId(2)}'`);
    assert.deepStrictEqual((await claim()).rows.map((row) => row.id), [feedId(2)]);
  });

  it('skips tagged and merged feeds', async () => {
    await record(1, tagging(space));
    await db.exec(`update public.feeds set merged_into = '${feedId(1)}' where id = '${feedId(2)}'`);
    assert.deepStrictEqual((await claim()).rows.map((row) => row.id), [feedId(3), feedId(4), feedId(5)]);
  });

  it('returns the ten newest item titles and the site host', async () => {
    for (let i = 0; i < 12; i++) {
      await db.exec(`insert into public.items (feed_id, item_key, title, first_seen_at, sort_at)
        values ('${feedId(1)}', 'k${i}', 'Title ${i}', now(), now() - interval '${i} hours')`);
    }
    const first = (await claim(1)).rows[0];
    assert.strictEqual(first?.item_titles.length, 10);
    assert.strictEqual(first?.item_titles[0], 'Title 0');
    assert.strictEqual(first?.site_host, 'f1.test');
  });
});

describe('topic visibility', () => {
  const feedsWith = async (n: number, topic: Tagging['topics'][number]) => {
    for (let i = 1; i <= n; i++) {
      await pin(i);
      await record(i, tagging(topic));
    }
  };

  it('shows a proposed topic only once three gated feeds carry it', async () => {
    await feedsWith(2, space);
    assert.deepStrictEqual(await visible(), []);
    await pin(3);
    await record(3, tagging(space));
    assert.deepStrictEqual(await visible(), ['space']);
  });

  it('does not count a feed the gate keeps out', async () => {
    await feedsWith(2, space);
    await record(3, tagging(space));
    assert.deepStrictEqual(await visible(), []);
  });

  it('does not count a weak assignment', async () => {
    await feedsWith(2, space);
    await pin(3);
    await record(3, tagging({ ...space, weight: 0.4 }));
    assert.deepStrictEqual(await visible(), []);
  });

  it('shows an active topic with one feed', async () => {
    await feedsWith(1, space);
    await db.exec(`update public.topics set status = 'active' where slug = 'space'`);
    assert.deepStrictEqual(await visible(), ['space']);
  });

  it('never shows a rejected topic', async () => {
    await feedsWith(3, space);
    await db.exec(`update public.topics set status = 'rejected' where slug = 'space'`);
    assert.deepStrictEqual(await visible(), []);
  });

  it('rejects removed crowd source and merged status enum values', async () => {
    await assert.rejects(
      db.exec(`insert into public.topics (slug, name, created_by) values ('crowd-test', 'Crowd', 'crowd')`),
      { code: '22P02' },
    );
    await assert.rejects(
      db.exec(`insert into public.topics (slug, name, status, created_by) values ('merged-test', 'Merged', 'merged', 'admin')`),
      { code: '22P02' },
    );
  });

  it('lets an admin row hide the AI row for the same pair', async () => {
    await feedsWith(3, space);
    await db.exec(`insert into public.feed_topics (feed_id, topic_id, source, weight)
      select '${feedId(3)}', id, 'admin', 0 from public.topics where slug = 'space'`);
    assert.deepStrictEqual(await visible(), []);
  });

  it('lets an admin row add a topic the AI missed', async () => {
    await feedsWith(2, space);
    await pin(3);
    await record(3, tagging({ slug: 'film', name: 'Film', weight: 0.9 }));
    await db.exec(`insert into public.feed_topics (feed_id, topic_id, source, weight)
      select '${feedId(3)}', id, 'admin', 1 from public.topics where slug = 'space'`);
    assert.deepStrictEqual(await visible(), ['space']);
  });
});

describe('explore_topics and topic_feeds', () => {
  beforeEach(async () => {
    for (let n = 1; n <= 3; n++) await pin(n);
    await record(1, tagging(space));
    await record(2, tagging({ ...space, weight: 0.6 }));
    await record(3, tagging({ ...space, weight: 0.95 }, { slug: 'film', name: 'Film', weight: 0.2 }));
    await record(4, tagging(space));
  });

  it('lists visible topics for a reader', async () => {
    const topics = await as(db, reader, () => db.query<{ slug: string }>('select slug from public.explore_topics()'));
    assert.deepStrictEqual(topics.rows.map((row) => row.slug), ['space']);
  });

  it('lists a topic’s gated feeds by weight above 0.3', async () => {
    const id = await topicId('space');
    const feeds = await as(db, reader, () => db.query<{ id: string }>('select id from public.topic_feeds($1)', [id]));
    assert.deepStrictEqual(feeds.rows.map((row) => row.id).sort(), [feedId(1), feedId(2), feedId(3)]);
  });

  it('leaves out low-weight assignments and ungated feeds', async () => {
    const id = await topicId('film');
    const feeds = await as(db, reader, () => db.query<{ id: string }>('select id from public.topic_feeds($1)', [id]));
    assert.deepStrictEqual(feeds.rows, []);
  });

  it('lists active and proposed topic names for the tagger, not rejected ones', async () => {
    await db.exec(`update public.topics set status = 'rejected' where slug = 'film'`);
    const names = await as(db, service, () => db.query<{ slug: string }>('select slug from public.topic_names()'));
    assert.deepStrictEqual(names.rows.map((row) => row.slug), ['space']);
  });
});
