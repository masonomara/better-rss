import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, resetData } from './harness.ts';

const GUEST = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';
const feedId = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;

const guest: Actor = { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } };
const other: Actor = { role: 'authenticated', claims: { sub: OTHER, is_anonymous: true } };

type Row = { id: number; feed_id: string; sort_at: string; feed_title: string };

let db: PGlite;

const timeline = (actor: Actor, before?: Row, limit = 50) =>
  as(db, actor, () =>
    db.query<Row>('select id, feed_id, sort_at::text, feed_title from public.get_timeline($1, $2, $3)', [
      before?.sort_at ?? null,
      before?.id ?? null,
      limit,
    ]),
  );

const addItems = async (feed: number, count: number, startHour = 0) => {
  for (let i = 0; i < count; i++) {
    const at = `2026-11-20T${String(startHour + i).padStart(2, '0')}:00:00Z`;
    await db.query(
      `insert into public.items (feed_id, item_key, title, first_seen_at, sort_at) values ($1, $2, $3, $4, $4)`,
      [feedId(feed), `f${feed}-${i}`, `Item ${feed}-${i}`, at],
    );
  }
};

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into auth.users (id, is_anonymous) values ('${GUEST}', true), ('${OTHER}', true);
    insert into public.feeds (id, url, title, starter) values
      ('${feedId(1)}', 'https://one.test/feed', 'One', true),
      ('${feedId(2)}', 'https://two.test/feed', 'Two', true),
      ('${feedId(3)}', 'https://three.test/feed', 'Three', false),
      ('${feedId(4)}', 'https://four.test/feed', 'Four', false),
      ('${feedId(5)}', 'https://five.test/feed', 'Five', false);
  `);
});

const follow = (user: string, ...feeds: number[]) =>
  db.exec(
    feeds.map((n) => `insert into public.follows (user_id, feed_id) values ('${user}', '${feedId(n)}');`).join('\n'),
  );

describe('get_timeline order', () => {
  it('sorts by sort_at then id, newest first, across feeds', async () => {
    await follow(GUEST, 3, 4, 5);
    await addItems(3, 3, 0);
    await addItems(4, 3, 1);
    const result = await timeline(guest);
    const keys = result.rows.map((row) => [row.sort_at, row.id]);
    const sorted = [...keys].sort((a, b) => String(b[0]).localeCompare(String(a[0])) || Number(b[1]) - Number(a[1]));
    assert.deepStrictEqual(keys, sorted);
    assert.strictEqual(result.rows.length, 6);
  });

  it('breaks sort_at ties by id descending', async () => {
    await follow(GUEST, 3, 4, 5);
    await db.exec(`
      insert into public.items (feed_id, item_key, first_seen_at, sort_at) values
        ('${feedId(3)}', 'a', '2026-11-20T10:00:00Z', '2026-11-20T10:00:00Z'),
        ('${feedId(4)}', 'b', '2026-11-20T10:00:00Z', '2026-11-20T10:00:00Z'),
        ('${feedId(5)}', 'c', '2026-11-20T10:00:00Z', '2026-11-20T10:00:00Z');
    `);
    const ids = (await timeline(guest)).rows.map((row) => row.id);
    assert.deepStrictEqual(
      ids,
      [...ids].sort((a, b) => b - a),
    );
  });

  it('pages with a keyset cursor and yields every item exactly once', async () => {
    await follow(GUEST, 3, 4, 5);
    await addItems(3, 7, 0);
    await addItems(4, 7, 2);
    await db.exec(`
      insert into public.items (feed_id, item_key, first_seen_at, sort_at)
      select '${feedId(5)}', 'tie-' || n, '2026-11-20T12:00:00Z', '2026-11-20T12:00:00Z' from generate_series(1, 5) n;
    `);
    const seen: number[] = [];
    let cursor: Row | undefined;
    for (let page = 0; page < 20; page++) {
      const rows = (await timeline(guest, cursor, 4)).rows;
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
    assert.strictEqual((await timeline(guest, undefined, 1000)).rows.length, 100);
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

  const feeds = async (actor: Actor) => [...new Set((await timeline(actor)).rows.map((row) => row.feed_id))].sort();

  it('returns media_url', async () => {
    await follow(GUEST, 3);
    await db.exec(`update public.items set media_url = 'https://cdn.test/a.mp3' where feed_id = '${feedId(3)}'`);
    const rows = await as(db, guest, () =>
      db.query<{ media_url: string | null }>('select media_url from public.get_timeline(null, null, 50)'),
    );
    assert.deepStrictEqual(rows.rows, [
      { media_url: 'https://cdn.test/a.mp3' },
      { media_url: 'https://cdn.test/a.mp3' },
    ]);
  });

  it('shows starter feeds to anon', async () => {
    assert.deepStrictEqual(await feeds({ role: 'anon' }), [feedId(1), feedId(2)]);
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
    assert.deepStrictEqual(await feeds({ role: 'anon' }), [feedId(2)]);
  });

  it('uses the override title through feeds_public', async () => {
    await db.exec(`update public.feeds set title_override = 'Renamed' where id = '${feedId(1)}'`);
    const titles = (await timeline({ role: 'anon' })).rows
      .filter((row) => row.feed_id === feedId(1))
      .map((row) => row.feed_title);
    assert.deepStrictEqual(new Set(titles), new Set(['Renamed']));
  });
});

describe('get_follows and get_reader', () => {
  it('lists follows A to Z with overrides', async () => {
    await follow(GUEST, 4, 3);
    await db.exec(`update public.feeds set title_override = 'Aardvark' where id = '${feedId(4)}'`);
    const rows = await as(db, guest, () => db.query<{ title: string }>('select title from public.get_follows()'));
    assert.deepStrictEqual(
      rows.rows.map((row) => row.title),
      ['Aardvark', 'Three'],
    );
  });

  it('returns one item for the reader, readable by anon', async () => {
    await db.exec(
      `insert into public.items (feed_id, item_key, title, content_html, first_seen_at, sort_at) values ('${feedId(3)}', 'x', 'T', '<p>hi</p>', now(), now())`,
    );
    const id = (await db.query<{ id: number }>('select id from public.items')).rows[0]?.id;
    const rows = await as(db, { role: 'anon' }, () =>
      db.query<{ content_html: string; feed_title: string }>(
        'select content_html, feed_title from public.get_reader($1)',
        [id],
      ),
    );
    assert.deepStrictEqual(rows.rows, [{ content_html: '<p>hi</p>', feed_title: 'Three' }]);
  });
});

describe('get_timeline by tag', () => {
  const TAG = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const EMPTY = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  const byTag = (actor: Actor, tag: string) =>
    as(db, actor, () =>
      db.query<Row>('select id, feed_id, sort_at::text, feed_title from public.get_timeline(p_tag_id => $1)', [tag]),
    );

  beforeEach(async () => {
    await db.exec(`
      insert into public.tags (id, user_id, name) values ('${TAG}', '${GUEST}', 'Tech'), ('${EMPTY}', '${GUEST}', 'Empty');
    `);
  });

  it('shows only that tag’s feeds', async () => {
    await follow(GUEST, 3, 4);
    await db.exec(
      `insert into public.feed_tags (user_id, feed_id, tag_id) values ('${GUEST}', '${feedId(3)}', '${TAG}')`,
    );
    await addItems(3, 2);
    await addItems(4, 2);
    const feeds = new Set((await byTag(guest, TAG)).rows.map((row) => row.feed_id));
    assert.deepStrictEqual([...feeds], [feedId(3)]);
  });

  it('returns nothing for an empty tag instead of the starter feeds', async () => {
    await follow(GUEST, 3);
    await addItems(1, 2);
    assert.strictEqual((await byTag(guest, EMPTY)).rows.length, 0);
  });

  it('ignores another user’s tag', async () => {
    await follow(GUEST, 3);
    await follow(OTHER, 3);
    await db.exec(
      `insert into public.feed_tags (user_id, feed_id, tag_id) values ('${GUEST}', '${feedId(3)}', '${TAG}')`,
    );
    await addItems(3, 2);
    assert.strictEqual((await byTag(other, TAG)).rows.length, 0);
  });

  it('returns duration_s and media_url', async () => {
    await follow(GUEST, 3);
    await addItems(3, 1);
    await db.exec(`update public.items set duration_s = 253, media_url = 'https://cdn.test/a.mp3'`);
    const rows = await as(db, guest, () =>
      db.query<{ duration_s: number; media_url: string }>('select duration_s, media_url from public.get_timeline()'),
    );
    assert.deepStrictEqual(rows.rows, [{ duration_s: 253, media_url: 'https://cdn.test/a.mp3' }]);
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

  const keys = (actor: Actor, sql: string, params: unknown[] = []) =>
    as(db, actor, () =>
      db.query<{ item_key: string }>(
        `select i.item_key from ${sql} t join public.items i on i.id = t.id order by t.sort_at desc, t.id desc`,
        params,
      ),
    ).then((r) => r.rows.map((row) => row.item_key));

  beforeEach(async () => {
    await follow(GUEST, 3);
    for (const [n, [key, url, duration]] of ITEMS.entries()) {
      const at = `2026-11-20T${String(20 - n).padStart(2, '0')}:00:00Z`;
      await db.query(
        `insert into public.items (feed_id, item_key, url, duration_s, first_seen_at, sort_at) values ($1, $2, $3, $4, $5, $5)`,
        [feedId(3), key, url, duration, at],
      );
    }
  });

  it('hides Shorts by link and by a 1–60 s /watch duration by default', async () => {
    assert.deepStrictEqual(await keys(guest, 'public.get_timeline()'), ['w240', 'wnull', 'w0', 'pod30']);
  });

  it('returns everything with p_shorts => true', async () => {
    assert.deepStrictEqual(
      await keys(guest, 'public.get_timeline(p_shorts => true)'),
      ITEMS.map(([key]) => key),
    );
  });

  it('filters before the limit, so a page stays full', async () => {
    assert.deepStrictEqual(await keys(guest, 'public.get_timeline(p_limit => 2)'), ['w240', 'wnull']);
    const first = (
      await as(db, guest, () => db.query<Row>('select id, sort_at::text from public.get_timeline(p_limit => 1)'))
    ).rows[0];
    assert.deepStrictEqual(await keys(guest, 'public.get_timeline($1, $2, 2)', [first?.sort_at, first?.id]), [
      'wnull',
      'w0',
    ]);
  });

  it('filters a tag timeline too', async () => {
    await db.exec(`
      insert into public.tags (id, user_id, name) values ('${TAG}', '${GUEST}', 'Video');
      insert into public.feed_tags (user_id, feed_id, tag_id) values ('${GUEST}', '${feedId(3)}', '${TAG}');
    `);
    assert.deepStrictEqual(await keys(guest, 'public.get_timeline(p_tag_id => $1)', [TAG]), [
      'w240',
      'wnull',
      'w0',
      'pod30',
    ]);
    assert.strictEqual((await keys(guest, 'public.get_timeline(p_tag_id => $1, p_shorts => true)', [TAG])).length, 6);
  });

  it('hides Shorts from anon on the starter timeline', async () => {
    await db.exec(`update public.items set feed_id = '${feedId(1)}'; delete from public.follows;`);
    assert.deepStrictEqual(await keys({ role: 'anon' }, 'public.get_timeline()'), ['w240', 'wnull', 'w0', 'pod30']);
  });
});
