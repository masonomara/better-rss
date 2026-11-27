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

  it('stores the feed categories on insert, replaces them by id, and treats a missing list as empty', async () => {
    const created = await ingest([item('a')], [], { categories: ['Space', 'Film'] });
    const read = async () =>
      (await db.query<{ categories: string[] }>(`select categories from public.feeds where id = $1`, [created.feed_id])).rows[0]?.categories;
    expect(await read()).toEqual(['Space', 'Film']);
    await as(db, { role: 'service_role' }, () =>
      db.query('select public.ingest_feed($1, $2, $3, $4)', [JSON.stringify({ ...feed, categories: ['Music'] }), '[]', [], created.feed_id]),
    );
    expect(await read()).toEqual(['Music']);
    await as(db, { role: 'service_role' }, () =>
      db.query('select public.ingest_feed($1, $2, $3, $4)', [JSON.stringify(feed), '[]', [], created.feed_id]),
    );
    expect(await read()).toEqual([]);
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

describe('ingest_feed by id', () => {
  const byId = async (feedId: string, items: object[], overrides: object = {}) => {
    const result = await as(db, { role: 'service_role' }, () =>
      db.query<{ ingest_feed: IngestResult }>('select public.ingest_feed($1, $2, $3, $4) as ingest_feed', [
        JSON.stringify({ ...feed, ...overrides }),
        JSON.stringify(items),
        [],
        feedId,
      ]),
    );
    const row = result.rows[0];
    if (!row) throw new Error('no result');
    return row.ingest_feed;
  };

  it('updates the claimed feed even when the url in the payload differs', async () => {
    const { feed_id } = await ingest([item('a')]);
    const saved = await byId(feed_id, [item('a'), item('b')], { url: 'https://moved.example.com/feed', title: 'Moved' });
    expect(saved).toMatchObject({ feed_id, inserted: 1 });
    const rows = await db.query<{ url: string; title: string }>('select url, title from public.feeds');
    expect(rows.rows).toEqual([{ url: 'https://example.com/feed', title: 'Moved' }]);
  });

  it('keeps the stored image when a refresh has none', async () => {
    const { feed_id } = await ingest([item('a')], [], { image_url: 'https://example.com/og.png' });
    await byId(feed_id, [item('a')], { image_url: null });
    const rows = await db.query<{ image_url: string }>('select image_url from public.feeds');
    expect(rows.rows[0]?.image_url).toBe('https://example.com/og.png');
  });

  it('stores reader_ready and updates it on a changed item', async () => {
    const { feed_id } = await ingest([item('a', { reader_ready: 'false' })]);
    expect(await byId(feed_id, [{ ...item('a'), reader_ready: true }])).toMatchObject({ inserted: 0, updated: 1 });
    const rows = await db.query<{ reader_ready: boolean }>('select reader_ready from public.items');
    expect(rows.rows[0]?.reader_ready).toBe(true);
  });

  it('does not touch schedule or health columns', async () => {
    const { feed_id } = await ingest([item('a')]);
    await db.exec(`update public.feeds set health = 'failing', consecutive_errors = 4, next_fetch_at = '2030-01-01'`);
    await byId(feed_id, [item('a')]);
    const rows = await db.query<{ health: string; consecutive_errors: number; next_fetch_at: string }>(
      'select health, consecutive_errors, next_fetch_at::text from public.feeds',
    );
    expect(rows.rows[0]).toMatchObject({ health: 'failing', consecutive_errors: 4 });
    expect(rows.rows[0]?.next_fetch_at).toContain('2030-01-01');
  });
});

describe('find_feed', () => {
  it('skips merged feeds and returns follower counts', async () => {
    const { feed_id } = await ingest([item('a')]);
    const found = await as(db, { role: 'service_role' }, () =>
      db.query<{ id: string; followers: number }>(`select id, followers::int as followers from public.find_feed('https://example.com/feed')`),
    );
    expect(found.rows[0]).toMatchObject({ id: feed_id, followers: 0 });
    await db.exec(`update public.feeds set merged_into = id`);
    const gone = await as(db, { role: 'service_role' }, () =>
      db.query(`select * from public.find_feed('https://example.com/feed')`),
    );
    expect(gone.rows).toHaveLength(0);
  });
});
