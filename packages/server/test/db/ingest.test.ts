import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, rejection, resetData } from './harness.ts';

type IngestResult = { feed_id: string; inserted: number; updated: number };

const feed = { url: 'https://example.com/feed', site_url: 'https://example.com', kind: 'article', title: 'Example', title_raw: 'Example' };
const item = (key: string, fields: Record<string, string | null> = {}) => ({
  item_key: key,
  url: `https://example.com/${key}`,
  title: `Title ${key}`,
  summary: 's',
  content_html: null,
  image_url: null,
  author: null,
  published_at: '2026-11-20T10:00:00Z',
  first_seen_at: '2026-11-20T10:05:00Z',
  sort_at: '2026-11-20T10:05:00Z',
  ...fields,
});

let db: PGlite;

const ingest = async (items: object[], aliases: string[] = [], overrides: object = {}) => {
  const result = await as(db, { role: 'service_role' }, () =>
    db.query<{ ingest_feed: IngestResult }>('select public.ingest_feed($1, $2, $3) as ingest_feed', [
      JSON.stringify({ ...feed, ...overrides }),
      JSON.stringify(items),
      aliases,
    ]),
  );
  const row = result.rows[0];
  if (!row) throw new Error('no result');
  return row.ingest_feed;
};

beforeAll(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
});

describe('ingest_feed', () => {
  it('inserts once and is idempotent on a re-run', async () => {
    const first = await ingest([item('a'), item('b')]);
    expect(first).toMatchObject({ inserted: 2, updated: 0 });
    const second = await ingest([item('a'), item('b')]);
    expect(second).toMatchObject({ feed_id: first.feed_id, inserted: 0, updated: 0 });
  });

  it('counts a changed title as an update and keeps sort_at and first_seen_at', async () => {
    await ingest([item('a')]);
    const changed = item('a', { title: 'Edited', sort_at: '2030-01-01T00:00:00Z', first_seen_at: '2030-01-01T00:00:00Z' });
    expect(await ingest([changed])).toMatchObject({ inserted: 0, updated: 1 });
    const row = await db.query<{ title: string; sort_at: string; first_seen_at: string }>(
      `select title, sort_at::text, first_seen_at::text from public.items`,
    );
    expect(row.rows[0]?.title).toBe('Edited');
    expect(row.rows[0]?.sort_at).toContain('2026-11-20 10:05:00');
    expect(row.rows[0]?.first_seen_at).toContain('2026-11-20 10:05:00');
  });

  it('stores aliases and skips an alias equal to the feed url', async () => {
    await ingest([item('a')], ['https://alias.test/x', 'https://example.com/feed']);
    const rows = await db.query<{ url: string }>('select url from public.feed_aliases');
    expect(rows.rows.map((r) => r.url)).toEqual(['https://alias.test/x']);
  });

  it('resolves a feed by its alias with find_feed', async () => {
    const { feed_id } = await ingest([item('a')], ['https://alias.test/x']);
    const byAlias = await as(db, { role: 'service_role' }, () =>
      db.query<{ id: string }>(`select * from public.find_feed('https://alias.test/x')`),
    );
    expect(byAlias.rows[0]?.id).toBe(feed_id);
    const missing = await as(db, { role: 'service_role' }, () =>
      db.query(`select * from public.find_feed('https://nope.test')`),
    );
    expect(missing.rows).toHaveLength(0);
  });

  it('assigns higher ids to newer items within a batch', async () => {
    await ingest([
      item('new', { sort_at: '2026-11-20T10:05:00Z' }),
      item('old', { sort_at: '2026-11-19T10:05:00Z' }),
      item('mid', { sort_at: '2026-11-20T08:00:00Z' }),
    ]);
    const rows = await db.query<{ item_key: string }>('select item_key from public.items order by id');
    expect(rows.rows.map((r) => r.item_key)).toEqual(['old', 'mid', 'new']);
  });

  it('rejects a payload that repeats an item_key', async () => {
    const result = await rejection(ingest([item('a'), item('a')]));
    expect(result.message).toMatch(/cannot affect row a second time|duplicate key/);
  });

  it('updates feed metadata and validators on re-ingest', async () => {
    await ingest([item('a')], [], { etag: '"v1"' });
    await ingest([item('a')], [], { etag: '"v2"', title: 'Renamed' });
    const rows = await db.query<{ title: string; etag: string }>('select title, etag from public.feeds');
    expect(rows.rows).toEqual([{ title: 'Renamed', etag: '"v2"' }]);
  });
});

describe('touch_feed', () => {
  it('records the status and returns the title, url and item count', async () => {
    const { feed_id } = await ingest([item('a'), item('b')]);
    const touched = await as(db, { role: 'service_role' }, () =>
      db.query<{ title: string; url: string; total: string }>(`select * from public.touch_feed($1, 304)`, [feed_id]),
    );
    expect(touched.rows[0]).toMatchObject({ title: 'Example', url: 'https://example.com/feed' });
    expect(Number(touched.rows[0]?.total)).toBe(2);
    const status = await db.query<{ last_status: number }>('select last_status from public.feeds');
    expect(status.rows[0]?.last_status).toBe(304);
  });
});

describe('fetch queue', () => {
  it('claims jobs once until the visibility timeout and completes them', async () => {
    await db.exec(`select pgmq.send('fetch_feeds', '{"url":"https://a.test"}'), pgmq.send('fetch_feeds', '{"url":"https://b.test"}')`);
    const claimed = await as(db, { role: 'service_role' }, () =>
      db.query<{ msg_id: string; message: { url: string } }>('select * from public.claim_fetch_jobs(5)'),
    );
    expect(claimed.rows.map((r) => r.message.url)).toEqual(['https://a.test', 'https://b.test']);
    const again = await as(db, { role: 'service_role' }, () => db.query('select * from public.claim_fetch_jobs(5)'));
    expect(again.rows).toHaveLength(0);
    const done = await as(db, { role: 'service_role' }, () =>
      db.query<{ complete_fetch_job: boolean }>('select public.complete_fetch_job($1)', [Number(claimed.rows[0]?.msg_id)]),
    );
    expect(done.rows[0]?.complete_fetch_job).toBe(true);
  });
});
