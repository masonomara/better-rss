import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, resetData } from './harness.ts';

const USER = '00000000-0000-0000-0001-000000000001';
const reader: Actor = { role: 'authenticated', claims: { sub: USER, is_anonymous: true } };
const feedId = (n: number) => `00000000-0000-0000-0002-${String(n).padStart(12, '0')}`;

type Row = { id: number; sort_at: string; title: string; feed_title: string };

let db: PGlite;

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into public.feeds (id, url, title, section, description, health, last_success_at, site_url)
      values ('${feedId(1)}', 'https://one.test/feed', 'One', 'Daily', 'About one', 'failing', '2026-11-20T10:00:00Z', 'https://one.test'),
             ('${feedId(2)}', 'https://two.test/feed', 'Two', null, null, 'ok', null, null);
  `);
});

const addItems = async (feed: number, count: number, sameTime = false) => {
  for (let i = 0; i < count; i++) {
    const at = sameTime ? '2026-11-20T12:00:00Z' : `2026-11-20T${String(i % 24).padStart(2, '0')}:00:00Z`;
    await db.query(
      `insert into public.items (feed_id, item_key, title, first_seen_at, sort_at) values ($1, $2, $3, $4, $4)`,
      [feedId(feed), `k${feed}-${i}`, `Item ${i}`, at],
    );
  }
};

const page = (feed: number, before?: Row, limit = 50) =>
  as(db, reader, () =>
    db.query<Row>('select id, sort_at::text, title, feed_title from public.get_feed_items($1, $2, $3, $4)', [
      feedId(feed),
      before?.sort_at ?? null,
      before?.id ?? null,
      limit,
    ]),
  ).then((result) => result.rows);

describe('get_feed', () => {
  const feed = (id: string) =>
    as(db, reader, () =>
      db.query<{
        id: string;
        title: string;
        section: string | null;
        health: string;
        last_success_at: string | null;
        site_url: string | null;
      }>('select id, title, section, health, last_success_at::text, site_url from public.get_feed($1)', [id]),
    );

  it('returns the header fields and the health the Phase 3 line needs', async () => {
    const row = (await feed(feedId(1))).rows[0];
    assert.partialDeepStrictEqual(row, {
      id: feedId(1),
      title: 'One',
      section: 'Daily',
      health: 'failing',
      site_url: 'https://one.test',
    });
    assert.ok(row?.last_success_at?.includes('2026-11-20'));
  });

  it('follows an admin title override', async () => {
    await db.exec(`update public.feeds set title_override = 'Uno' where id = '${feedId(1)}'`);
    assert.strictEqual((await feed(feedId(1))).rows[0]?.title, 'Uno');
  });

  it('answers a merged feed’s id with the feed it merged into', async () => {
    await db.exec(`update public.feeds set merged_into = '${feedId(2)}' where id = '${feedId(1)}'`);
    assert.deepStrictEqual(
      (await feed(feedId(1))).rows.map((row) => row.id),
      [feedId(2)],
    );
  });

  it('returns nothing for an unknown feed', async () => {
    assert.deepStrictEqual((await feed(feedId(9))).rows, []);
  });
});

describe('get_feed_items', () => {
  it('lists one feed’s items newest first with the publication name', async () => {
    await addItems(1, 3);
    await addItems(2, 2);
    const rows = await page(1);
    assert.deepStrictEqual(
      rows.map((row) => row.title),
      ['Item 2', 'Item 1', 'Item 0'],
    );
    assert.deepStrictEqual(new Set(rows.map((row) => row.feed_title)), new Set(['One']));
  });

  it('returns media_url', async () => {
    await addItems(1, 1);
    await db.exec(`update public.items set media_url = 'https://cdn.test/a.mp3'`);
    const rows = await as(db, reader, () =>
      db.query<{ media_url: string }>('select media_url from public.get_feed_items($1)', [feedId(1)]),
    );
    assert.deepStrictEqual(rows.rows, [{ media_url: 'https://cdn.test/a.mp3' }]);
  });

  it('pages with a keyset cursor and yields every item exactly once', async () => {
    await addItems(1, 7);
    const seen: number[] = [];
    let before: Row | undefined;
    for (let i = 0; i < 5; i++) {
      const rows = await page(1, before, 3);
      if (rows.length === 0) break;
      seen.push(...rows.map((row) => row.id));
      before = rows.at(-1);
    }
    assert.strictEqual(seen.length, 7);
    assert.strictEqual(new Set(seen).size, 7);
  });

  it('breaks sort_at ties by id, newest first, across a page boundary', async () => {
    await addItems(1, 6, true);
    const first = await page(1, undefined, 3);
    const second = await page(1, first.at(-1), 3);
    const ids = [...first, ...second].map((row) => row.id);
    assert.deepStrictEqual(
      ids,
      [...ids].sort((a, b) => b - a),
    );
    assert.strictEqual(new Set(ids).size, 6);
  });

  it('caps a page at 100', async () => {
    await addItems(1, 120);
    assert.strictEqual((await page(1, undefined, 500)).length, 100);
  });
});

describe('get_feed_items Shorts filter', () => {
  beforeEach(async () => {
    await db.exec(`
      insert into public.items (feed_id, item_key, url, duration_s, first_seen_at, sort_at) values
        ('${feedId(1)}', 'short', 'https://m.youtube.com/shorts/aaaaaaaaaaa', null, now(), '2026-11-20T05:00:00Z'),
        ('${feedId(1)}', 'w45', 'https://youtube.com/watch?v=bbbbbbbbbbb', 45, now(), '2026-11-20T04:00:00Z'),
        ('${feedId(1)}', 'w240', 'https://www.youtube.com/watch?v=ccccccccccc', 240, now(), '2026-11-20T03:00:00Z'),
        ('${feedId(1)}', 'article', 'https://one.test/a', 30, now(), '2026-11-20T02:00:00Z');
    `);
  });

  const keys = (sql: string) =>
    as(db, reader, () =>
      db.query<{ item_key: string }>(
        `select i.item_key from ${sql} t join public.items i on i.id = t.id order by t.sort_at desc`,
        [feedId(1)],
      ),
    ).then((r) => r.rows.map((row) => row.item_key));

  it('hides Shorts by default', async () => {
    assert.deepStrictEqual(await keys('public.get_feed_items($1)'), ['w240', 'article']);
  });

  it('keeps a page full when Shorts sit above it', async () => {
    assert.deepStrictEqual(await keys('public.get_feed_items($1, p_limit => 1)'), ['w240']);
  });

  it('returns Shorts with p_shorts => true', async () => {
    assert.deepStrictEqual(await keys('public.get_feed_items($1, p_shorts => true)'), [
      'short',
      'w45',
      'w240',
      'article',
    ]);
  });
});
