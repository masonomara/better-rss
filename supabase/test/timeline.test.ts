import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { type Actor, createDb, feedId, maker, resetData, signedIn, userId } from './harness.ts';
import { pgliteRpc, type RpcArgs } from './pglite-rpc.ts';

const GUEST = userId(1);
const OTHER = userId(2);

const guest = signedIn(GUEST);
const other = signedIn(OTHER);
const anon: Actor = { role: 'anon' };

const db = await createDb();
const make = maker(db);
const rpc = (actor: Actor) => pgliteRpc(db, actor);

type Cursor = { id: number; sort_at: string };

const timeline = (actor: Actor, before?: Cursor, limit = 50) =>
  rpc(actor)('get_timeline', { p_before_sort_at: before?.sort_at, p_before_id: before?.id, p_limit: limit });

const addItems = async (feed: number, count: number, startHour = 0) => {
  for (let i = 0; i < count; i++) {
    const at = `2026-11-20T${String(startHour + i).padStart(2, '0')}:00:00Z`;
    await make.item({ feed_id: feedId(feed), item_key: `f${feed}-${i}`, title: `Item ${feed}-${i}`, sort_at: at });
  }
};

const follow = (user: string, ...feeds: number[]) => make.follow(user, ...feeds.map(feedId));

beforeEach(async () => {
  await resetData(db);
  await make.user({ id: GUEST });
  await make.user({ id: OTHER });
  for (const [i, title] of ['One', 'Two', 'Three', 'Four', 'Five'].entries()) {
    await make.feed({ id: feedId(i + 1), title, starter: i < 2 });
  }
});

describe('get_timeline order', () => {
  it('sorts by sort_at then id, newest first, across feeds', async () => {
    await follow(GUEST, 3, 4, 5);
    await addItems(3, 3, 0);
    await addItems(4, 3, 1);
    const rows = await timeline(guest);
    const keys = rows.map((row) => [row.sort_at, row.id] as const);
    const sorted = [...keys].sort((a, b) => b[0].localeCompare(a[0]) || b[1] - a[1]);
    assert.deepStrictEqual(keys, sorted);
    assert.strictEqual(rows.length, 6);
  });

  it('breaks sort_at ties by id descending', async () => {
    await follow(GUEST, 3, 4, 5);
    for (const [feed, key] of [
      [3, 'a'],
      [4, 'b'],
      [5, 'c'],
    ] as const) {
      await make.item({ feed_id: feedId(feed), item_key: key, sort_at: '2026-11-20T10:00:00Z' });
    }
    const ids = (await timeline(guest)).map((row) => row.id);
    assert.deepStrictEqual(
      ids,
      [...ids].sort((a, b) => b - a),
    );
  });

  it('pages with a keyset cursor and yields every item exactly once', async () => {
    await follow(GUEST, 3, 4, 5);
    await addItems(3, 7, 0);
    await addItems(4, 7, 2);
    for (let n = 1; n <= 5; n++) {
      await make.item({ feed_id: feedId(5), item_key: `tie-${n}`, sort_at: '2026-11-20T12:00:00Z' });
    }
    const seen: number[] = [];
    let cursor: Cursor | undefined;
    for (let page = 0; page < 20; page++) {
      const rows = await timeline(guest, cursor, 4);
      if (rows.length === 0) break;
      seen.push(...rows.map((row) => row.id));
      cursor = rows.at(-1);
    }
    assert.strictEqual(seen.length, 19);
    assert.strictEqual(new Set(seen).size, 19);
  });

  it('caps a page at 100 rows', async () => {
    await follow(GUEST, 3);
    await db.exec(`
      insert into public.items (feed_id, item_key, first_seen_at, sort_at)
      select '${feedId(3)}', 'k' || n, now(), now() - make_interval(secs => n) from generate_series(1, 130) n;
    `);
    assert.strictEqual((await timeline(guest, undefined, 1000)).length, 100);
  });
});

describe('get_timeline sources', () => {
  beforeEach(async () => {
    await addItems(1, 2, 0);
    await addItems(2, 2, 3);
    await addItems(3, 2, 6);
    await addItems(4, 2, 9);
    await addItems(5, 2, 12);
  });

  const feeds = async (actor: Actor) => [...new Set((await timeline(actor)).map((row) => row.feed_id))].sort();

  it('returns media_url', async () => {
    await follow(GUEST, 3);
    await db.exec(`update public.items set media_url = 'https://cdn.test/a.mp3' where feed_id = '${feedId(3)}'`);
    const rows = await rpc(guest)('get_timeline');
    assert.deepStrictEqual(
      rows.map((row) => row.media_url),
      ['https://cdn.test/a.mp3', 'https://cdn.test/a.mp3'],
    );
  });

  it('shows starter feeds to anon', async () => {
    assert.deepStrictEqual(await feeds(anon), [feedId(1), feedId(2)]);
  });

  it('drops the starter feeds at the first follow', async () => {
    await follow(GUEST, 3);
    assert.deepStrictEqual(await feeds(guest), [feedId(3)]);
  });

  it('keeps only followed feeds with more follows', async () => {
    await follow(GUEST, 3, 4, 5);
    assert.deepStrictEqual(await feeds(guest), [feedId(3), feedId(4), feedId(5)]);
  });

  it('brings the starter feeds back after unfollowing everything', async () => {
    await follow(GUEST, 3);
    await db.exec(`delete from public.follows where user_id = '${GUEST}'`);
    assert.deepStrictEqual(await feeds(guest), [feedId(1), feedId(2)]);
  });

  it('never shows another user their follows', async () => {
    await follow(GUEST, 3, 4, 5);
    assert.deepStrictEqual(await feeds(other), [feedId(1), feedId(2)]);
  });

  it('excludes a merged starter feed', async () => {
    await db.exec(`update public.feeds set merged_into = '${feedId(2)}' where id = '${feedId(1)}'`);
    assert.deepStrictEqual(await feeds(anon), [feedId(2)]);
  });

  it('uses the override title through feeds_public', async () => {
    await db.exec(`update public.feeds set title_override = 'Renamed' where id = '${feedId(1)}'`);
    const titles = (await timeline(anon)).filter((row) => row.feed_id === feedId(1)).map((row) => row.feed_title);
    assert.deepStrictEqual(new Set(titles), new Set(['Renamed']));
  });
});

describe('get_follows and get_reader', () => {
  it('lists follows A to Z with overrides', async () => {
    await follow(GUEST, 4, 3);
    await db.exec(`update public.feeds set title_override = 'Aardvark' where id = '${feedId(4)}'`);
    const rows = await rpc(guest)('get_follows');
    assert.deepStrictEqual(
      rows.map((row) => row.title),
      ['Aardvark', 'Three'],
    );
  });

  it('returns one item for the reader, readable by anon', async () => {
    const id = await make.item({ feed_id: feedId(3), item_key: 'x', title: 'T', content_html: '<p>hi</p>' });
    const rows = await rpc(anon)('get_reader', { p_item_id: id });
    assert.deepStrictEqual(
      rows.map(({ content_html, feed_title }) => ({ content_html, feed_title })),
      [{ content_html: '<p>hi</p>', feed_title: 'Three' }],
    );
  });
});

describe('get_timeline by tag', () => {
  const TAG = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const EMPTY = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  const byTag = (actor: Actor, tag: string) => rpc(actor)('get_timeline', { p_tag_id: tag });

  beforeEach(async () => {
    await make.row('tags', { id: TAG, user_id: GUEST, name: 'Tech' }, { id: EMPTY, user_id: GUEST, name: 'Empty' });
  });

  it('shows only that tag’s feeds', async () => {
    await follow(GUEST, 3, 4);
    await make.row('feed_tags', { user_id: GUEST, feed_id: feedId(3), tag_id: TAG });
    await addItems(3, 2);
    await addItems(4, 2);
    const feeds = new Set((await byTag(guest, TAG)).map((row) => row.feed_id));
    assert.deepStrictEqual([...feeds], [feedId(3)]);
  });

  it('returns nothing for an empty tag instead of the starter feeds', async () => {
    await follow(GUEST, 3);
    await addItems(1, 2);
    assert.strictEqual((await byTag(guest, EMPTY)).length, 0);
  });

  it('ignores another user’s tag', async () => {
    await follow(GUEST, 3);
    await follow(OTHER, 3);
    await make.row('feed_tags', { user_id: GUEST, feed_id: feedId(3), tag_id: TAG });
    await addItems(3, 2);
    assert.strictEqual((await byTag(other, TAG)).length, 0);
  });

  it('returns duration_s and media_url', async () => {
    await follow(GUEST, 3);
    await make.item({ feed_id: feedId(3), duration_s: 253, media_url: 'https://cdn.test/a.mp3' });
    const rows = await rpc(guest)('get_timeline');
    assert.deepStrictEqual(
      rows.map(({ duration_s, media_url }) => ({ duration_s, media_url })),
      [{ duration_s: 253, media_url: 'https://cdn.test/a.mp3' }],
    );
  });
});

describe('get_timeline Shorts filter', () => {
  const TAG = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  // Newest first: a 240 s /watch, then the two Shorts (by link, and a 45 s /watch), /watch with null and 0, and a 30 s non-YouTube item.
  const ITEMS: [key: string, url: string, duration: number | null][] = [
    ['w240', 'https://www.youtube.com/watch?v=ccccccccccc', 240],
    ['short', 'https://www.youtube.com/shorts/aaaaaaaaaaa', null],
    ['w45', 'https://www.youtube.com/watch?v=bbbbbbbbbbb', 45],
    ['wnull', 'https://www.youtube.com/watch?v=ddddddddddd', null],
    ['w0', 'https://www.youtube.com/watch?v=eeeeeeeeeee', 0],
    ['pod30', 'https://pod.test/ep.mp3', 30],
  ];
  const keyOf = new Map(ITEMS.map(([key, url]) => [url, key]));

  const keys = async (actor: Actor, args: RpcArgs<'get_timeline'> = {}) =>
    (await rpc(actor)('get_timeline', args)).map((row) => keyOf.get(row.url));

  beforeEach(async () => {
    await follow(GUEST, 3);
    for (const [n, [key, url, duration]] of ITEMS.entries()) {
      const at = `2026-11-20T${String(20 - n).padStart(2, '0')}:00:00Z`;
      await make.item({ feed_id: feedId(3), item_key: key, url, duration_s: duration, sort_at: at });
    }
  });

  it('hides Shorts by link and by a 1–60 s /watch duration by default', async () => {
    assert.deepStrictEqual(await keys(guest), ['w240', 'wnull', 'w0', 'pod30']);
  });

  it('returns everything with p_shorts => true', async () => {
    assert.deepStrictEqual(
      await keys(guest, { p_shorts: true }),
      ITEMS.map(([key]) => key),
    );
  });

  it('filters before the limit, so a page stays full', async () => {
    assert.deepStrictEqual(await keys(guest, { p_limit: 2 }), ['w240', 'wnull']);
    const [first] = await rpc(guest)('get_timeline', { p_limit: 1 });
    assert.deepStrictEqual(
      await keys(guest, { p_before_sort_at: first?.sort_at, p_before_id: first?.id, p_limit: 2 }),
      ['wnull', 'w0'],
    );
  });

  it('filters a tag timeline too', async () => {
    await make.row('tags', { id: TAG, user_id: GUEST, name: 'Video' });
    await make.row('feed_tags', { user_id: GUEST, feed_id: feedId(3), tag_id: TAG });
    assert.deepStrictEqual(await keys(guest, { p_tag_id: TAG }), ['w240', 'wnull', 'w0', 'pod30']);
    assert.strictEqual((await keys(guest, { p_tag_id: TAG, p_shorts: true })).length, 6);
  });

  it('hides Shorts from anon on the starter timeline', async () => {
    await db.exec(`update public.items set feed_id = '${feedId(1)}'; delete from public.follows;`);
    assert.deepStrictEqual(await keys(anon), ['w240', 'wnull', 'w0', 'pod30']);
  });
});
