import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createDb, feedId, maker, resetData, signedIn, userId } from './harness.ts';
import { pgliteRpc, type RpcArgs } from './pglite-rpc.ts';

const USER = userId(1);
const reader = signedIn(USER);

type Cursor = { id: number; sort_at: string };

const db = await createDb();
const make = maker(db);
const rpc = pgliteRpc(db, reader);

beforeEach(async () => {
  await resetData(db);
  await make.feed({
    id: feedId(1),
    url: 'https://one.test/feed',
    title: 'One',
    section: 'Daily',
    description: 'About one',
    health: 'failing',
    last_success_at: '2026-11-20T10:00:00Z',
    site_url: 'https://one.test',
  });
  await make.feed({ id: feedId(2), url: 'https://two.test/feed', title: 'Two', health: 'ok' });
});

const addItems = async (feed: number, count: number, sameTime = false) => {
  for (let i = 0; i < count; i++) {
    const at = sameTime ? '2026-11-20T12:00:00Z' : `2026-11-20T${String(i % 24).padStart(2, '0')}:00:00Z`;
    await make.item({ feed_id: feedId(feed), item_key: `k${feed}-${i}`, title: `Item ${i}`, sort_at: at });
  }
};

const page = (feed: number, before?: Cursor, limit = 50) =>
  rpc('get_feed_items', {
    p_feed_id: feedId(feed),
    p_before_sort_at: before?.sort_at,
    p_before_id: before?.id,
    p_limit: limit,
  });

describe('get_feed', () => {
  const feed = (id: string) => rpc('get_feed', { p_feed_id: id });

  it('returns the header fields and the health the Phase 3 line needs', async () => {
    const [row] = await feed(feedId(1));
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
    assert.strictEqual((await feed(feedId(1)))[0]?.title, 'Uno');
  });

  it('answers a merged feed’s id with the feed it merged into', async () => {
    await db.exec(`update public.feeds set merged_into = '${feedId(2)}' where id = '${feedId(1)}'`);
    assert.deepStrictEqual(
      (await feed(feedId(1))).map((row) => row.id),
      [feedId(2)],
    );
  });

  it('returns nothing for an unknown feed', async () => {
    assert.deepStrictEqual(await feed(feedId(9)), []);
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
    const rows = await rpc('get_feed_items', { p_feed_id: feedId(1) });
    assert.deepStrictEqual(
      rows.map((row) => row.media_url),
      ['https://cdn.test/a.mp3'],
    );
  });

  it('pages with a keyset cursor and yields every item exactly once', async () => {
    await addItems(1, 7);
    const seen: number[] = [];
    let before: Cursor | undefined;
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
  // Newest first.
  const ITEMS: [key: string, url: string, duration: number | null][] = [
    ['short', 'https://m.youtube.com/shorts/aaaaaaaaaaa', null],
    ['w45', 'https://youtube.com/watch?v=bbbbbbbbbbb', 45],
    ['w240', 'https://www.youtube.com/watch?v=ccccccccccc', 240],
    ['article', 'https://one.test/a', 30],
  ];
  const keyOf = new Map(ITEMS.map(([key, url]) => [url, key]));

  beforeEach(async () => {
    for (const [n, [key, url, duration]] of ITEMS.entries()) {
      await make.item({
        feed_id: feedId(1),
        item_key: key,
        url,
        duration_s: duration,
        first_seen_at: new Date().toISOString(),
        sort_at: `2026-11-20T0${5 - n}:00:00Z`,
      });
    }
  });

  const keys = async (args: Omit<RpcArgs<'get_feed_items'>, 'p_feed_id'> = {}) =>
    (await rpc('get_feed_items', { p_feed_id: feedId(1), ...args })).map((row) => keyOf.get(row.url));

  it('hides Shorts by default', async () => {
    assert.deepStrictEqual(await keys(), ['w240', 'article']);
  });

  it('keeps a page full when Shorts sit above it', async () => {
    assert.deepStrictEqual(await keys({ p_limit: 1 }), ['w240']);
  });

  it('returns Shorts with p_shorts => true', async () => {
    assert.deepStrictEqual(await keys({ p_shorts: true }), ['short', 'w45', 'w240', 'article']);
  });
});
