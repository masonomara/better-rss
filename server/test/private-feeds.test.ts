import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, rejection, resetData, runCronJob } from './harness.ts';

const OWNER = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';
const GUEST = '33333333-3333-3333-3333-333333333333';
const PRIV_URL = 'https://news.substack.com/feed/private/secret123';
const PUB_FEED = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const owner: Actor = { role: 'authenticated', claims: { sub: OWNER, is_anonymous: false } };
const other: Actor = { role: 'authenticated', claims: { sub: OTHER, is_anonymous: false } };
const guest: Actor = { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } };
const service: Actor = { role: 'service_role' };

let db: PGlite;

const sampleFeed = (url: string, title = 'Secret Newsletter') => ({
  url,
  site_url: 'https://news.substack.com',
  kind: 'article',
  title_raw: title,
  title,
  section: null,
  description: 'Paid subscribers only',
  image_url: null,
  etag: null,
  last_modified: null,
  content_hash: 'h1',
  categories: [],
});

const sampleItem = (key: string, title: string, sortAt = '2026-12-01T10:00:00Z') => ({
  item_key: key,
  url: `https://news.substack.com/p/${key}`,
  title,
  summary: title,
  content_html: `<p>${title}</p>`,
  image_url: null,
  author: 'Author',
  published_at: sortAt,
  first_seen_at: sortAt,
  sort_at: sortAt,
  reader_ready: true,
});

async function ingestPrivate(
  ownerId: string,
  url: string,
  items: object[],
  aliases: string[] = [],
  title = 'Secret Newsletter',
) {
  const res = await as(db, service, () =>
    db.query<{ ingest_feed: { feed_id: string; inserted: number } }>(
      'select public.ingest_feed($1, $2, $3, $4, $5) as ingest_feed',
      [JSON.stringify(sampleFeed(url, title)), JSON.stringify(items), aliases, null, ownerId],
    ),
  );
  return res.rows[0]!.ingest_feed.feed_id;
}

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into auth.users (id, email, is_anonymous) values
      ('${OWNER}', 'owner@test.dev', false),
      ('${OTHER}', 'other@test.dev', false),
      ('${GUEST}', null, true);
    insert into public.feeds (id, url, title, starter, explore_override, last_success_at)
      values ('${PUB_FEED}', 'https://public.test/feed', 'Public Feed', true, true, now());
    insert into public.items (feed_id, item_key, url, title, first_seen_at, sort_at)
      values ('${PUB_FEED}', 'pub-1', 'https://public.test/1', 'Public Item', now(), now());
  `);
});

describe('private feed isolation', () => {
  it('hides private feeds and items from anon and other users across tables, views, and RPCs', async () => {
    const privId = await ingestPrivate(
      OWNER,
      PRIV_URL,
      [sampleItem('k1', 'Secret Issue 1')],
      ['https://alias.secret.test/'],
    );
    const itemId = (await db.query<{ id: number }>(`select id from public.items where feed_id = '${privId}'`)).rows[0]!
      .id;
    await db.exec(`insert into public.follows (user_id, feed_id) values ('${OWNER}', '${privId}')`);

    // Owner sees is_private = true across feeds_public, get_feed, get_follows, get_timeline, search_feeds, article_source
    await as(db, owner, async () => {
      assert.strictEqual((await db.query(`select 1 from public.feeds where id = '${privId}'`)).rows.length, 1);
      assert.strictEqual((await db.query(`select 1 from public.items where id = ${itemId}`)).rows.length, 1);
      assert.deepStrictEqual(
        (await db.query<{ is_private: boolean }>(`select is_private from public.feeds_public where id = '${privId}'`))
          .rows,
        [{ is_private: true }],
      );
      assert.deepStrictEqual(
        (await db.query<{ is_private: boolean }>(`select is_private from public.get_feed('${privId}')`)).rows,
        [{ is_private: true }],
      );
      assert.deepStrictEqual(
        (await db.query<{ is_private: boolean }>(`select is_private from public.get_follows()`)).rows,
        [{ is_private: true }],
      );
      assert.strictEqual((await db.query(`select 1 from public.get_feed_items('${privId}')`)).rows.length, 1);
      assert.strictEqual((await db.query(`select 1 from public.get_reader(${itemId})`)).rows.length, 1);
      assert.strictEqual((await db.query(`select 1 from public.get_timeline() where id = ${itemId}`)).rows.length, 1);
      assert.strictEqual((await db.query(`select 1 from public.search_feeds('Secret')`)).rows.length, 1);
    });

    const ownerSource = await as(db, service, () =>
      db.query(`select 1 from public.article_source(${itemId}, '${OWNER}')`),
    );
    assert.strictEqual(ownerSource.rows.length, 1);

    // Second user sees nothing anywhere
    await as(db, other, async () => {
      assert.strictEqual((await db.query(`select 1 from public.feeds where id = '${privId}'`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.items where id = ${itemId}`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.feeds_public where id = '${privId}'`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.item_cards where id = ${itemId}`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.get_feed('${privId}')`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.get_feed_items('${privId}')`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.get_reader(${itemId})`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.get_timeline() where id = ${itemId}`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.search_feeds('Secret')`)).rows.length, 0);
    });

    const otherSource = await as(db, service, () =>
      db.query(`select 1 from public.article_source(${itemId}, '${OTHER}')`),
    );
    assert.strictEqual(otherSource.rows.length, 0);

    // Anon sees nothing anywhere
    await as(db, { role: 'anon' }, async () => {
      assert.strictEqual((await db.query(`select 1 from public.feeds where id = '${privId}'`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.items where id = ${itemId}`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.feeds_public where id = '${privId}'`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.item_cards where id = ${itemId}`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.get_reader(${itemId})`)).rows.length, 0);
      assert.strictEqual((await db.query(`select 1 from public.get_timeline() where id = ${itemId}`)).rows.length, 0);
    });

    // Cross-user follow, bookmark, and like fail with 42501
    await as(db, other, async () => {
      assert.strictEqual(
        (await rejection(db.exec(`insert into public.follows (feed_id) values ('${privId}')`))).code,
        '42501',
      );
      assert.strictEqual(
        (await rejection(db.exec(`insert into public.bookmarks (item_id) values (${itemId})`))).code,
        '42501',
      );
      assert.strictEqual(
        (await rejection(db.exec(`insert into public.likes (item_id) values (${itemId})`))).code,
        '42501',
      );
    });

    // No aliases created for private feeds
    assert.strictEqual((await db.query(`select 1 from public.feed_aliases`)).rows.length, 0);
  });

  it('gives two users separate rows, items, and find_feed results for the same private URL', async () => {
    const idA = await ingestPrivate(OWNER, PRIV_URL, [sampleItem('k1', 'Copy A')]);
    const idB = await ingestPrivate(OTHER, PRIV_URL, [sampleItem('k1', 'Copy B')]);
    assert.notStrictEqual(idA, idB);

    const findA = await as(db, service, () =>
      db.query<{ id: string }>('select id from public.find_feed($1, $2)', [PRIV_URL, OWNER]),
    );
    const findB = await as(db, service, () =>
      db.query<{ id: string }>('select id from public.find_feed($1, $2)', [PRIV_URL, OTHER]),
    );
    const findPublic = await as(db, service, () =>
      db.query<{ id: string }>('select id from public.find_feed($1, $2)', [PRIV_URL, null]),
    );

    assert.deepStrictEqual(findA.rows, [{ id: idA }]);
    assert.deepStrictEqual(findB.rows, [{ id: idB }]);
    assert.deepStrictEqual(findPublic.rows, []);
  });

  it('excludes private feeds from Explore, topics, suggestions, starter timeline, and tagger claims', async () => {
    const privId = await ingestPrivate(OWNER, PRIV_URL, [sampleItem('k1', 'Hidden Post')]);
    await db.exec(`
      update public.feeds set explore_override = true, starter = true, last_success_at = now() where id = '${privId}';
      insert into public.topics (id, slug, name, status, created_by) values ('10000000-0000-0000-0000-000000000001', 'paid', 'Paid', 'active', 'admin');
      insert into public.feed_topics (feed_id, topic_id, source, weight) values ('${privId}', '10000000-0000-0000-0000-000000000001', 'admin', 1);
      insert into public.follows (user_id, feed_id) values ('${OWNER}', '${privId}');
    `);

    assert.ok(
      !(await db.query<{ id: string }>('select id from private.explore_feeds')).rows.some((r) => r.id === privId),
    );
    assert.ok(
      !(
        await as(db, service, () => db.query<{ id: string }>('select id from public.claim_untagged_feeds(20)'))
      ).rows.some((r) => r.id === privId),
    );

    await as(db, other, async () => {
      assert.ok(
        !(await db.query<{ id: string }>('select id from public.explore_popular()')).rows.some((r) => r.id === privId),
      );
      assert.ok(
        !(await db.query<{ id: string }>('select id from public.explore_random()')).rows.some((r) => r.id === privId),
      );
      assert.strictEqual((await db.query(`select 1 from public.explore_topics()`)).rows.length, 0);
      assert.ok(
        !(await db.query<{ id: string }>('select id from public.inline_suggestions(3)')).rows.some(
          (r) => r.id === privId,
        ),
      );
      assert.ok(
        !(await db.query<{ id: string }>('select id from public.get_timeline()')).rows.some((r) => r.id === privId),
      );
      assert.strictEqual((await db.query(`select 1 from public.search_feeds('Secret')`)).rows.length, 0);
    });
  });

  it('keeps move_feed_url isolated per owner and skips feed_aliases for private feeds', async () => {
    const idA = await ingestPrivate(OWNER, 'https://priv.test/old?token=a', [sampleItem('k1', 'A')]);
    const idB = await ingestPrivate(OTHER, 'https://priv.test/new?token=a', [sampleItem('k1', 'B')]);

    const moved = await as(db, service, () =>
      db.query<{ move_feed_url: string }>(`select public.move_feed_url($1, $2)`, [
        idA,
        'https://priv.test/new?token=a',
      ]),
    );
    assert.strictEqual(moved.rows[0]?.move_feed_url, idA);
    assert.strictEqual(
      (await db.query<{ id: string }>(`select id from public.feeds where id = '${idB}' and merged_into is null`)).rows
        .length,
      1,
    );
    assert.strictEqual((await db.query(`select 1 from public.feed_aliases`)).rows.length, 0);
  });
});

describe('private feeds merge_guest', () => {
  const mintToken = async () =>
    (await as(db, guest, () => db.query<{ create_merge_token: string }>('select public.create_merge_token()'))).rows[0]!
      .create_merge_token;

  it('transfers unique private feeds and remaps overlapping private URLs including older saved items', async () => {
    const uniqueUrl = 'https://unique.test/feed?token=g1';
    const guestUnique = await ingestPrivate(GUEST, uniqueUrl, [sampleItem('u1', 'Unique Post')]);
    const guestDup = await ingestPrivate(GUEST, PRIV_URL, [
      sampleItem('shared', 'Shared Post', '2026-12-02T10:00:00Z'),
      sampleItem('older-saved', 'Older Saved Post', '2026-11-01T10:00:00Z'),
      sampleItem('older-unsaved', 'Older Unsaved Post', '2026-11-01T09:00:00Z'),
    ]);
    const ownerDup = await ingestPrivate(OWNER, PRIV_URL, [
      sampleItem('shared', 'Shared Post', '2026-12-02T10:00:00Z'),
    ]);

    const gSharedItem = (
      await db.query<{ id: number }>(
        `select id from public.items where feed_id = '${guestDup}' and item_key = 'shared'`,
      )
    ).rows[0]!.id;
    const gOlderSaved = (
      await db.query<{ id: number }>(
        `select id from public.items where feed_id = '${guestDup}' and item_key = 'older-saved'`,
      )
    ).rows[0]!.id;
    const aSharedItem = (
      await db.query<{ id: number }>(
        `select id from public.items where feed_id = '${ownerDup}' and item_key = 'shared'`,
      )
    ).rows[0]!.id;

    await db.exec(`
      insert into public.follows (user_id, feed_id) values ('${GUEST}', '${guestUnique}'), ('${GUEST}', '${guestDup}');
      insert into public.tags (id, user_id, name) values
        ('a1000000-0000-0000-0000-000000000001', '${GUEST}', 'Paid'),
        ('a2000000-0000-0000-0000-000000000002', '${OWNER}', 'paid');
      insert into public.feed_tags (user_id, feed_id, tag_id) values
        ('${GUEST}', '${guestDup}', 'a1000000-0000-0000-0000-000000000001');
      insert into public.collections (id, user_id, name) values
        ('c1000000-0000-0000-0000-000000000001', '${GUEST}', 'Read Later'),
        ('c2000000-0000-0000-0000-000000000002', '${OWNER}', 'read later');
      insert into public.bookmarks (user_id, item_id, collection_id) values
        ('${GUEST}', ${gSharedItem}, 'c1000000-0000-0000-0000-000000000001'),
        ('${GUEST}', ${gOlderSaved}, 'c1000000-0000-0000-0000-000000000001');
      insert into public.likes (user_id, item_id) values
        ('${GUEST}', ${gSharedItem}),
        ('${GUEST}', ${gOlderSaved});
      insert into public.reading_state (user_id, timeline, top_sort_at, top_item_id) values
        ('${GUEST}', 'page:${guestDup}', '2026-12-05T10:00:00Z', ${gSharedItem});
    `);

    const token = await mintToken();
    await as(db, owner, () => db.query('select public.merge_guest($1)', [token]));

    // Unique private feed transferred ownership
    assert.deepStrictEqual(
      (await db.query<{ owner_id: string }>(`select owner_id from public.feeds where id = '${guestUnique}'`)).rows,
      [{ owner_id: OWNER }],
    );

    // Duplicate guest feed deleted; owner's feed kept
    assert.strictEqual((await db.query(`select 1 from public.feeds where id = '${guestDup}'`)).rows.length, 0);

    // Overlapping bookmark/like mapped to owner's shared item ID and owner's collection
    const bookmarks = await db.query<{ item_id: number; collection_id: string }>(
      `select item_id, collection_id from public.bookmarks where user_id = '${OWNER}' order by item_id`,
    );
    assert.deepStrictEqual(bookmarks.rows, [
      { item_id: gOlderSaved, collection_id: 'c2000000-0000-0000-0000-000000000002' },
      { item_id: aSharedItem, collection_id: 'c2000000-0000-0000-0000-000000000002' },
    ]);

    const olderFeed = await db.query<{ feed_id: string }>(`select feed_id from public.items where id = ${gOlderSaved}`);
    assert.deepStrictEqual(olderFeed.rows, [{ feed_id: ownerDup }]);

    const likes = await db.query<{ item_id: number }>(
      `select item_id from public.likes where user_id = '${OWNER}' order by item_id`,
    );
    assert.deepStrictEqual(
      likes.rows.map((r) => r.item_id),
      [gOlderSaved, aSharedItem],
    );

    // Follow, feed_tag, and reading_state remapped to ownerDup
    assert.strictEqual(
      (await db.query(`select 1 from public.follows where user_id = '${OWNER}' and feed_id = '${ownerDup}'`)).rows
        .length,
      1,
    );
    assert.deepStrictEqual(
      (
        await db.query<{ tag_id: string }>(
          `select tag_id from public.feed_tags where user_id = '${OWNER}' and feed_id = '${ownerDup}'`,
        )
      ).rows,
      [{ tag_id: 'a2000000-0000-0000-0000-000000000002' }],
    );
    assert.strictEqual(
      (
        await db.query(
          `select 1 from public.reading_state where user_id = '${OWNER}' and timeline = 'page:${ownerDup}'`,
        )
      ).rows.length,
      1,
    );

    // Guest deleted
    assert.strictEqual((await db.query(`select 1 from auth.users where id = '${GUEST}'`)).rows.length, 0);
  });

  it('merges a guest private feed whose URL matches a merged private feed row owned by the account', async () => {
    const oldUrl = 'https://priv.test/old?token=merge1';
    const newUrl = 'https://priv.test/new?token=merge1';
    const ownerOld = await ingestPrivate(OWNER, oldUrl, [sampleItem('o1', 'Old Post')]);
    const ownerNew = await ingestPrivate(OWNER, newUrl, [sampleItem('n1', 'New Post')]);

    // Merge ownerOld into ownerNew so ownerOld keeps oldUrl with merged_into = ownerNew.
    const moved = await as(db, service, () =>
      db.query<{ move_feed_url: string }>('select public.move_feed_url($1, $2)', [ownerOld, newUrl]),
    );
    assert.strictEqual(moved.rows[0]?.move_feed_url, ownerNew);

    const guestOld = await ingestPrivate(GUEST, oldUrl, [sampleItem('g1', 'Guest Saved Post')]);
    const gItem = (
      await db.query<{ id: number }>(`select id from public.items where feed_id = '${guestOld}' and item_key = 'g1'`)
    ).rows[0]!.id;
    await db.exec(`
      insert into public.follows (user_id, feed_id) values ('${GUEST}', '${guestOld}');
      insert into public.bookmarks (user_id, item_id) values ('${GUEST}', ${gItem});
      insert into public.likes (user_id, item_id) values ('${GUEST}', ${gItem});
    `);

    const token = await mintToken();
    await as(db, owner, () => db.query('select public.merge_guest($1)', [token]));

    assert.strictEqual((await db.query(`select 1 from public.feeds where id = '${guestOld}'`)).rows.length, 0);
    assert.deepStrictEqual(
      (await db.query<{ feed_id: string }>(`select feed_id from public.items where id = ${gItem}`)).rows,
      [{ feed_id: ownerNew }],
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.follows where user_id = '${OWNER}' and feed_id = '${ownerNew}'`)).rows
        .length,
      1,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.bookmarks where user_id = '${OWNER}' and item_id = ${gItem}`)).rows.length,
      1,
    );
    assert.strictEqual(
      (await db.query(`select 1 from public.likes where user_id = '${OWNER}' and item_id = ${gItem}`)).rows.length,
      1,
    );
    assert.strictEqual((await db.query(`select 1 from auth.users where id = '${GUEST}'`)).rows.length, 0);
  });
});

describe('private feeds account deletion and pruning', () => {
  it('allows DELETE FROM auth.users and prune_guests when user saved items from their own private feed, while blocking direct item delete', async () => {
    const privId = await ingestPrivate(OWNER, PRIV_URL, [sampleItem('k1', 'Saved Private Post')]);
    const itemId = (await db.query<{ id: number }>(`select id from public.items where feed_id = '${privId}'`)).rows[0]!
      .id;
    await db.exec(`
      insert into public.follows (user_id, feed_id) values ('${OWNER}', '${privId}');
      insert into public.bookmarks (user_id, item_id) values ('${OWNER}', ${itemId});
      insert into public.likes (user_id, item_id) values ('${OWNER}', ${itemId});
    `);

    // Direct item delete is still blocked (NO ACTION -> 23503)
    assert.strictEqual((await rejection(db.exec(`delete from public.items where id = ${itemId}`))).code, '23503');

    // Deleting the owner succeeds atomically
    await db.exec(`delete from auth.users where id = '${OWNER}'`);
    assert.strictEqual((await db.query(`select 1 from public.feeds where id = '${privId}'`)).rows.length, 0);
    assert.strictEqual((await db.query(`select 1 from public.bookmarks where user_id = '${OWNER}'`)).rows.length, 0);
    assert.strictEqual((await db.query(`select 1 from public.likes where user_id = '${OWNER}'`)).rows.length, 0);

    // prune_guests succeeds for an idle old guest owning a private feed without saves/follows
    const guestPriv = await ingestPrivate(GUEST, 'https://guest.test/feed?token=1', [
      sampleItem('g1', 'Guest Private'),
    ]);
    await db.exec(`update auth.users set created_at = now() - interval '400 days' where id = '${GUEST}'`);
    const pruned = await as(db, service, () => db.query<{ prune_guests: number }>('select public.prune_guests()'));
    assert.strictEqual(pruned.rows[0]?.prune_guests, 1);
    assert.strictEqual((await db.query(`select 1 from public.feeds where id = '${guestPriv}'`)).rows.length, 0);
  });

  it('prunes only stale unfollowed private feeds without saved items', async () => {
    const stale = await ingestPrivate(OWNER, 'https://stale.test/feed?token=1', [sampleItem('s1', 'Stale')]);
    const recent = await ingestPrivate(OWNER, 'https://recent.test/feed?token=1', [sampleItem('r1', 'Recent')]);
    const followed = await ingestPrivate(OWNER, 'https://followed.test/feed?token=1', [sampleItem('f1', 'Followed')]);
    const saved = await ingestPrivate(OWNER, 'https://saved.test/feed?token=1', [sampleItem('v1', 'Saved')]);
    const savedItem = (await db.query<{ id: number }>(`select id from public.items where feed_id = '${saved}'`))
      .rows[0]!.id;

    await db.exec(`
      update public.feeds set last_fetched_at = now() - interval '40 days' where id in ('${stale}', '${followed}', '${saved}', '${PUB_FEED}');
      update public.feeds set last_fetched_at = now() - interval '5 days' where id = '${recent}';
      insert into public.follows (user_id, feed_id) values ('${OWNER}', '${followed}');
      insert into public.bookmarks (user_id, item_id) values ('${OWNER}', ${savedItem});
    `);

    await runCronJob(db, 'prune-private-feeds');

    const remaining = (await db.query<{ id: string }>('select id from public.feeds order by id')).rows.map((r) => r.id);
    assert.deepStrictEqual(remaining, [recent, followed, saved, PUB_FEED].sort());
  });
});
