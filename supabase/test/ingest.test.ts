import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDb, feedId, rejection, resetData, SERVICE, userId } from './harness.ts';

type IngestResult = { feed_id: string; inserted: number; updated: number };

const feed = {
  url: 'https://example.com/feed',
  site_url: 'https://example.com',
  kind: 'article',
  title: 'Example',
  title_raw: 'Example',
};
const item = (key: string, fields: Record<string, string | number | null> = {}) => ({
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
  const result = await as(db, SERVICE, () =>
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

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
});

describe('ingest_feed', () => {
  it('inserts once and is idempotent on a re-run', async () => {
    const first = await ingest([item('a'), item('b')]);
    assert.partialDeepStrictEqual(first, { inserted: 2, updated: 0 });
    const second = await ingest([item('a'), item('b')]);
    assert.partialDeepStrictEqual(second, { feed_id: first.feed_id, inserted: 0, updated: 0 });
  });

  it('stores the feed categories on insert, replaces them by id, and treats a missing list as empty', async () => {
    const created = await ingest([item('a')], [], { categories: ['Space', 'Film'] });
    const read = async () =>
      (await db.query<{ categories: string[] }>(`select categories from public.feeds where id = $1`, [created.feed_id]))
        .rows[0]?.categories;
    assert.deepStrictEqual(await read(), ['Space', 'Film']);
    await as(db, SERVICE, () =>
      db.query('select public.ingest_feed($1, $2, $3, $4)', [
        JSON.stringify({ ...feed, categories: ['Music'] }),
        '[]',
        [],
        created.feed_id,
      ]),
    );
    assert.deepStrictEqual(await read(), ['Music']);
    await as(db, SERVICE, () =>
      db.query('select public.ingest_feed($1, $2, $3, $4)', [JSON.stringify(feed), '[]', [], created.feed_id]),
    );
    assert.deepStrictEqual(await read(), []);
  });

  it('counts a changed title as an update and keeps sort_at and first_seen_at', async () => {
    await ingest([item('a')]);
    const changed = item('a', {
      title: 'Edited',
      sort_at: '2030-01-01T00:00:00Z',
      first_seen_at: '2030-01-01T00:00:00Z',
    });
    assert.partialDeepStrictEqual(await ingest([changed]), { inserted: 0, updated: 1 });
    const row = await db.query<{ title: string; sort_at: string; first_seen_at: string }>(
      `select title, sort_at::text, first_seen_at::text from public.items`,
    );
    assert.strictEqual(row.rows[0]?.title, 'Edited');
    assert.ok(row.rows[0]?.sort_at.includes('2026-11-20 10:05:00'));
    assert.ok(row.rows[0]?.first_seen_at.includes('2026-11-20 10:05:00'));
  });

  it('stores aliases and skips an alias equal to the feed url', async () => {
    await ingest([item('a')], ['https://alias.test/x', 'https://example.com/feed']);
    const rows = await db.query<{ url: string }>('select url from public.feed_aliases');
    assert.deepStrictEqual(
      rows.rows.map((r) => r.url),
      ['https://alias.test/x'],
    );
  });

  it('resolves a feed by its alias with find_feed', async () => {
    const { feed_id } = await ingest([item('a')], ['https://alias.test/x']);
    const byAlias = await as(db, SERVICE, () =>
      db.query<{ id: string }>(`select * from public.find_feed('https://alias.test/x')`),
    );
    assert.strictEqual(byAlias.rows[0]?.id, feed_id);
    const missing = await as(db, SERVICE, () => db.query(`select * from public.find_feed('https://nope.test')`));
    assert.strictEqual(missing.rows.length, 0);
  });

  it('assigns higher ids to newer items within a batch', async () => {
    await ingest([
      item('new', { sort_at: '2026-11-20T10:05:00Z' }),
      item('old', { sort_at: '2026-11-19T10:05:00Z' }),
      item('mid', { sort_at: '2026-11-20T08:00:00Z' }),
    ]);
    const rows = await db.query<{ item_key: string }>('select item_key from public.items order by id');
    assert.deepStrictEqual(
      rows.rows.map((r) => r.item_key),
      ['old', 'mid', 'new'],
    );
  });

  it('rejects a payload that repeats an item_key', async () => {
    const result = await rejection(ingest([item('a'), item('a')]));
    assert.match(result.message, /cannot affect row a second time|duplicate key/);
  });

  it('stores media and duration, backfills a changed enclosure, and keeps a stored duration', async () => {
    const media = { media_url: 'https://cdn.example/a.mp3?t=1', media_type: 'audio/mpeg', duration_s: 1800 };
    assert.partialDeepStrictEqual(await ingest([item('a', media)]), { inserted: 1 });
    const read = async () =>
      (
        await db.query<{ media_url: string; media_type: string; duration_s: number }>(
          'select media_url, media_type, duration_s from public.items',
        )
      ).rows[0];
    assert.deepStrictEqual(await read(), media);

    const moved = { ...media, media_url: 'https://cdn.example/b.mp3' };
    assert.partialDeepStrictEqual(await ingest([item('a', moved)]), { inserted: 0, updated: 1 });
    assert.strictEqual((await read())?.media_url, 'https://cdn.example/b.mp3');

    assert.partialDeepStrictEqual(await ingest([item('a', { ...moved, duration_s: null })]), {
      inserted: 0,
      updated: 0,
    });
    assert.strictEqual((await read())?.duration_s, 1800);
  });

  it('updates feed metadata and validators on re-ingest', async () => {
    await ingest([item('a')], [], { etag: '"v1"' });
    await ingest([item('a')], [], { etag: '"v2"', title: 'Renamed' });
    const rows = await db.query<{ title: string; etag: string }>('select title, etag from public.feeds');
    assert.deepStrictEqual(rows.rows, [{ title: 'Renamed', etag: '"v2"' }]);
  });
});

describe('ingest_feed by id', () => {
  const byId = async (id: string, items: object[], overrides: object = {}) => {
    const result = await as(db, SERVICE, () =>
      db.query<{ ingest_feed: IngestResult }>('select public.ingest_feed($1, $2, $3, $4) as ingest_feed', [
        JSON.stringify({ ...feed, ...overrides }),
        JSON.stringify(items),
        [],
        id,
      ]),
    );
    const row = result.rows[0];
    if (!row) throw new Error('no result');
    return row.ingest_feed;
  };

  it('updates the claimed feed even when the url in the payload differs', async () => {
    const { feed_id } = await ingest([item('a')]);
    const saved = await byId(feed_id, [item('a'), item('b')], {
      url: 'https://moved.example.com/feed',
      title: 'Moved',
    });
    assert.partialDeepStrictEqual(saved, { feed_id, inserted: 1 });
    const rows = await db.query<{ url: string; title: string }>('select url, title from public.feeds');
    assert.deepStrictEqual(rows.rows, [{ url: 'https://example.com/feed', title: 'Moved' }]);
  });

  it('keeps the stored image when a refresh has none', async () => {
    const { feed_id } = await ingest([item('a')], [], { image_url: 'https://example.com/og.png' });
    await byId(feed_id, [item('a')], { image_url: null });
    const rows = await db.query<{ image_url: string }>('select image_url from public.feeds');
    assert.strictEqual(rows.rows[0]?.image_url, 'https://example.com/og.png');
  });

  it('stores reader_ready and updates it on a changed item', async () => {
    const { feed_id } = await ingest([item('a', { reader_ready: 'false' })]);
    assert.partialDeepStrictEqual(await byId(feed_id, [{ ...item('a'), reader_ready: true }]), {
      inserted: 0,
      updated: 1,
    });
    const rows = await db.query<{ reader_ready: boolean }>('select reader_ready from public.items');
    assert.strictEqual(rows.rows[0]?.reader_ready, true);
  });

  it('does not touch schedule or health columns', async () => {
    const { feed_id } = await ingest([item('a')]);
    await db.exec(`update public.feeds set health = 'failing', consecutive_errors = 4, next_fetch_at = '2030-01-01'`);
    await byId(feed_id, [item('a')]);
    const rows = await db.query<{ health: string; consecutive_errors: number; next_fetch_at: string }>(
      'select health, consecutive_errors, next_fetch_at::text from public.feeds',
    );
    assert.partialDeepStrictEqual(rows.rows[0], { health: 'failing', consecutive_errors: 4 });
    assert.ok(rows.rows[0]?.next_fetch_at.includes('2030-01-01'));
  });
});

describe('find_feed', () => {
  it('skips merged feeds and returns follower counts', async () => {
    const { feed_id } = await ingest([item('a')]);
    const found = await as(db, SERVICE, () =>
      db.query<{ id: string; followers: number }>(
        `select id, followers::int as followers from public.find_feed('https://example.com/feed')`,
      ),
    );
    assert.partialDeepStrictEqual(found.rows[0], { id: feed_id, followers: 0 });
    await db.exec(`update public.feeds set merged_into = id`);
    const gone = await as(db, SERVICE, () => db.query(`select * from public.find_feed('https://example.com/feed')`));
    assert.strictEqual(gone.rows.length, 0);
  });
});

describe('move_feed_url merge', () => {
  const A = userId(1);
  const TAG = 'a0000000-0000-0000-0000-00000000000a';

  beforeEach(async () => {
    await db.exec(`
      insert into auth.users (id, is_anonymous) values ('${A}', true);
      insert into public.feeds (id, url, title) values
        ('${feedId(2)}', 'https://two.test/feed', 'Two'),
        ('${feedId(3)}', 'https://three.test/feed', 'Three');
      insert into public.follows (user_id, feed_id) values ('${A}', '${feedId(2)}');
    `);
  });

  it('carries a follower’s feed tags onto the feed it merges into', async () => {
    await db.exec(`
      insert into public.follows (user_id, feed_id) values ('${A}', '${feedId(3)}');
      insert into public.tags (id, user_id, name) values ('${TAG}', '${A}', 'News');
      insert into public.feed_tags (user_id, feed_id, tag_id) values ('${A}', '${feedId(2)}', '${TAG}');
    `);
    await as(db, SERVICE, () =>
      db.query('select public.move_feed_url($1, $2)', [feedId(2), 'https://three.test/feed']),
    );
    const tags = await db.query<{ feed_id: string }>('select feed_id from public.feed_tags');
    assert.deepStrictEqual(tags.rows, [{ feed_id: feedId(3) }]);
    const follows = await db.query<{ feed_id: string }>('select feed_id from public.follows order by feed_id');
    assert.deepStrictEqual(follows.rows, [{ feed_id: feedId(3) }]);
  });

  it('keeps a feed’s tags in place when it only changes address', async () => {
    await db.exec(`
      insert into public.tags (id, user_id, name) values ('${TAG}', '${A}', 'News');
      insert into public.feed_tags (user_id, feed_id, tag_id) values ('${A}', '${feedId(2)}', '${TAG}');
    `);
    await as(db, SERVICE, () =>
      db.query('select public.move_feed_url($1, $2)', [feedId(2), 'https://new-home.test/feed']),
    );
    const tags = await db.query<{ feed_id: string }>('select feed_id from public.feed_tags');
    assert.deepStrictEqual(tags.rows, [{ feed_id: feedId(2) }]);
  });
});
