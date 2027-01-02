import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { Json } from '../../packages/feeds/src/database.types.ts';
import {
  type Actor,
  as,
  countRows,
  createDb,
  feedId,
  maker,
  rejection,
  resetData,
  runCronJob,
  signedIn,
  userId,
} from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const OWNER = userId(1);
const OTHER = userId(2);
const GUEST = userId(3);
const PRIV_URL = 'https://news.substack.com/feed/private/secret123';
const PUB_FEED = feedId(1);

const owner = signedIn(OWNER, false);
const other = signedIn(OTHER, false);
const guest = signedIn(GUEST);

const db = await createDb();
const make = maker(db);
const service = pgliteRpc(db);

const sampleFeed = (url: string) => ({
  url,
  site_url: 'https://news.substack.com',
  kind: 'article',
  title_raw: 'Secret Newsletter',
  title: 'Secret Newsletter',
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

async function ingestPrivate(ownerId: string, url: string, items: Json[], aliases: string[] = []) {
  const result = await service('ingest_feed', {
    p_feed: sampleFeed(url),
    p_items: items,
    p_aliases: aliases,
    p_owner_id: ownerId,
  });
  return (result as { feed_id: string }).feed_id;
}

const itemIdOf = async (feed: string, key: string) =>
  (await db.query<{ id: number }>('select id from public.items where feed_id = $1 and item_key = $2', [feed, key]))
    .rows[0]!.id;

beforeEach(async () => {
  await resetData(db);
  await make.user({ id: OWNER, email: 'owner@test.dev' });
  await make.user({ id: OTHER, email: 'other@test.dev' });
  await make.user({ id: GUEST });
  await make.feed({
    id: PUB_FEED,
    url: 'https://public.test/feed',
    starter: true,
    explore_override: true,
    last_success_at: new Date().toISOString(),
  });
  await make.item({ feed_id: PUB_FEED, url: 'https://public.test/1', title: 'Public Item' });
});

describe('private feed isolation', () => {
  it('hides private feeds and items from anon and other users across tables, views, and RPCs', async () => {
    const privId = await ingestPrivate(
      OWNER,
      PRIV_URL,
      [sampleItem('k1', 'Secret Issue 1')],
      ['https://alias.secret.test/'],
    );
    const itemId = await itemIdOf(privId, 'k1');
    await make.follow(OWNER, privId);

    // What a signed-in user reaches through the RPCs the app calls
    const reach = async (actor: Actor) => {
      const call = pgliteRpc(db, actor);
      return {
        feed: (await call('get_feed', { p_feed_id: privId })).map((row) => row.is_private),
        items: (await call('get_feed_items', { p_feed_id: privId })).length,
        reader: (await call('get_reader', { p_item_id: itemId })).length,
        timeline: (await call('get_timeline')).filter((row) => row.id === itemId).length,
        search: (await call('search_feeds', { p_query: 'Secret' })).length,
      };
    };
    const source = async (user: string) =>
      (await service('article_source', { p_item_id: itemId, p_user_id: user })).length;

    // Owner sees is_private = true across feeds_public, get_feed, get_follows, and reaches everything
    await as(db, owner, async () => {
      assert.strictEqual(await countRows(db, `select 1 from public.feeds where id = '${privId}'`), 1);
      assert.strictEqual(await countRows(db, `select 1 from public.items where id = ${itemId}`), 1);
      assert.deepStrictEqual(
        (await db.query<{ is_private: boolean }>(`select is_private from public.feeds_public where id = '${privId}'`))
          .rows,
        [{ is_private: true }],
      );
    });
    assert.deepStrictEqual(await reach(owner), { feed: [true], items: 1, reader: 1, timeline: 1, search: 1 });
    assert.deepStrictEqual(
      (await pgliteRpc(db, owner)('get_follows')).map((row) => row.is_private),
      [true],
    );
    assert.strictEqual(await source(OWNER), 1);

    // Second user sees nothing anywhere
    await as(db, other, async () => {
      assert.strictEqual(await countRows(db, `select 1 from public.feeds where id = '${privId}'`), 0);
      assert.strictEqual(await countRows(db, `select 1 from public.items where id = ${itemId}`), 0);
      assert.strictEqual(await countRows(db, `select 1 from public.feeds_public where id = '${privId}'`), 0);
      assert.strictEqual(await countRows(db, `select 1 from public.item_cards where id = ${itemId}`), 0);
    });
    assert.deepStrictEqual(await reach(other), { feed: [], items: 0, reader: 0, timeline: 0, search: 0 });
    assert.strictEqual(await source(OTHER), 0);

    // Anon sees nothing anywhere
    await as(db, { role: 'anon' }, async () => {
      assert.strictEqual(await countRows(db, `select 1 from public.feeds where id = '${privId}'`), 0);
      assert.strictEqual(await countRows(db, `select 1 from public.items where id = ${itemId}`), 0);
      assert.strictEqual(await countRows(db, `select 1 from public.feeds_public where id = '${privId}'`), 0);
      assert.strictEqual(await countRows(db, `select 1 from public.item_cards where id = ${itemId}`), 0);
    });
    const anon = pgliteRpc(db, { role: 'anon' });
    assert.deepStrictEqual(await anon('get_reader', { p_item_id: itemId }), []);
    assert.ok(!(await anon('get_timeline')).some((row) => row.id === itemId));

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
    assert.strictEqual(await countRows(db, `select 1 from public.feed_aliases`), 0);
  });

  it('gives two users separate rows, items, and find_feed results for the same private URL', async () => {
    const idA = await ingestPrivate(OWNER, PRIV_URL, [sampleItem('k1', 'Copy A')]);
    const idB = await ingestPrivate(OTHER, PRIV_URL, [sampleItem('k1', 'Copy B')]);
    assert.notStrictEqual(idA, idB);

    const find = async (user?: string) =>
      (await service('find_feed', { p_url: PRIV_URL, p_user_id: user })).map((row) => row.id);
    assert.deepStrictEqual(await find(OWNER), [idA]);
    assert.deepStrictEqual(await find(OTHER), [idB]);
    assert.deepStrictEqual(await find(), []);
  });

  it('excludes private feeds from Explore, topics, suggestions, starter timeline, and topic assignment claims', async () => {
    const privId = await ingestPrivate(OWNER, PRIV_URL, [sampleItem('k1', 'Hidden Post')]);
    await db.exec(
      `update public.feeds set explore_override = true, starter = true, last_success_at = now() where id = '${privId}'`,
    );
    const TOPIC = '10000000-0000-0000-0000-000000000001';
    await make.row('topics', { id: TOPIC, slug: 'paid', name: 'Paid', status: 'active', created_by: 'admin' });
    await make.row('feed_topics', { feed_id: privId, topic_id: TOPIC, source: 'admin', weight: 1 });
    await make.follow(OWNER, privId);

    const hasPrivate = (rows: { id: string }[]) => rows.some((row) => row.id === privId);
    assert.ok(!hasPrivate((await db.query<{ id: string }>('select id from private.explore_feeds')).rows));
    assert.ok(!hasPrivate(await service('claim_untagged_feeds', { p_limit: 20 })));

    const call = pgliteRpc(db, other);
    assert.ok(!hasPrivate(await call('explore_popular')));
    assert.ok(!hasPrivate(await call('explore_random')));
    assert.deepStrictEqual(await call('explore_topics'), []);
    assert.ok(!hasPrivate(await call('inline_suggestions', { p_limit: 3 })));
    assert.ok(!(await call('get_timeline')).some((row) => row.feed_id === privId));
    assert.deepStrictEqual(await call('search_feeds', { p_query: 'Secret' }), []);
  });

  it('keeps move_feed_url isolated per owner and skips feed_aliases for private feeds', async () => {
    const idA = await ingestPrivate(OWNER, 'https://priv.test/old?token=a', [sampleItem('k1', 'A')]);
    const idB = await ingestPrivate(OTHER, 'https://priv.test/new?token=a', [sampleItem('k1', 'B')]);

    const moved = await service('move_feed_url', { p_feed_id: idA, p_new_url: 'https://priv.test/new?token=a' });
    assert.strictEqual(moved, idA);
    assert.strictEqual(
      await countRows(db, `select 1 from public.feeds where id = '${idB}' and merged_into is null`),
      1,
    );
    assert.strictEqual(await countRows(db, `select 1 from public.feed_aliases`), 0);
  });
});

describe('private feeds merge_guest', () => {
  const merge = async () => {
    const token = await pgliteRpc(db, guest)('create_merge_token');
    await pgliteRpc(db, owner)('merge_guest', { p_token: token });
  };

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

    const gSharedItem = await itemIdOf(guestDup, 'shared');
    const gOlderSaved = await itemIdOf(guestDup, 'older-saved');
    const aSharedItem = await itemIdOf(ownerDup, 'shared');

    const GUEST_TAG = 'a1000000-0000-0000-0000-000000000001';
    const GUEST_COLLECTION = 'c1000000-0000-0000-0000-000000000001';
    await make.follow(GUEST, guestUnique, guestDup);
    await make.row(
      'tags',
      { id: GUEST_TAG, user_id: GUEST, name: 'Paid' },
      { id: 'a2000000-0000-0000-0000-000000000002', user_id: OWNER, name: 'paid' },
    );
    await make.row('feed_tags', { user_id: GUEST, feed_id: guestDup, tag_id: GUEST_TAG });
    await make.row(
      'collections',
      { id: GUEST_COLLECTION, user_id: GUEST, name: 'Read Later' },
      { id: 'c2000000-0000-0000-0000-000000000002', user_id: OWNER, name: 'read later' },
    );
    await make.row(
      'bookmarks',
      { user_id: GUEST, item_id: gSharedItem, collection_id: GUEST_COLLECTION },
      { user_id: GUEST, item_id: gOlderSaved, collection_id: GUEST_COLLECTION },
    );
    await make.row('likes', { user_id: GUEST, item_id: gSharedItem }, { user_id: GUEST, item_id: gOlderSaved });
    await make.row('reading_state', {
      user_id: GUEST,
      timeline: `page:${guestDup}`,
      top_sort_at: '2026-12-05T10:00:00Z',
      top_item_id: gSharedItem,
    });

    await merge();

    // Unique private feed transferred ownership
    assert.deepStrictEqual(
      (await db.query<{ owner_id: string }>(`select owner_id from public.feeds where id = '${guestUnique}'`)).rows,
      [{ owner_id: OWNER }],
    );

    // Duplicate guest feed deleted; owner's feed kept
    assert.strictEqual(await countRows(db, `select 1 from public.feeds where id = '${guestDup}'`), 0);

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
      await countRows(db, `select 1 from public.follows where user_id = '${OWNER}' and feed_id = '${ownerDup}'`),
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
      await countRows(
        db,
        `select 1 from public.reading_state where user_id = '${OWNER}' and timeline = 'page:${ownerDup}'`,
      ),
      1,
    );

    // Guest deleted
    assert.strictEqual(await countRows(db, `select 1 from auth.users where id = '${GUEST}'`), 0);
  });

  it('merges a guest private feed whose URL matches a merged private feed row owned by the account', async () => {
    const oldUrl = 'https://priv.test/old?token=merge1';
    const newUrl = 'https://priv.test/new?token=merge1';
    const ownerOld = await ingestPrivate(OWNER, oldUrl, [sampleItem('o1', 'Old Post')]);
    const ownerNew = await ingestPrivate(OWNER, newUrl, [sampleItem('n1', 'New Post')]);

    // Merge ownerOld into ownerNew so ownerOld keeps oldUrl with merged_into = ownerNew.
    assert.strictEqual(await service('move_feed_url', { p_feed_id: ownerOld, p_new_url: newUrl }), ownerNew);

    const guestOld = await ingestPrivate(GUEST, oldUrl, [sampleItem('g1', 'Guest Saved Post')]);
    const gItem = await itemIdOf(guestOld, 'g1');
    await make.follow(GUEST, guestOld);
    await make.row('bookmarks', { user_id: GUEST, item_id: gItem });
    await make.row('likes', { user_id: GUEST, item_id: gItem });

    await merge();

    assert.strictEqual(await countRows(db, `select 1 from public.feeds where id = '${guestOld}'`), 0);
    assert.deepStrictEqual(
      (await db.query<{ feed_id: string }>(`select feed_id from public.items where id = ${gItem}`)).rows,
      [{ feed_id: ownerNew }],
    );
    assert.strictEqual(
      await countRows(db, `select 1 from public.follows where user_id = '${OWNER}' and feed_id = '${ownerNew}'`),
      1,
    );
    assert.strictEqual(
      await countRows(db, `select 1 from public.bookmarks where user_id = '${OWNER}' and item_id = ${gItem}`),
      1,
    );
    assert.strictEqual(
      await countRows(db, `select 1 from public.likes where user_id = '${OWNER}' and item_id = ${gItem}`),
      1,
    );
    assert.strictEqual(await countRows(db, `select 1 from auth.users where id = '${GUEST}'`), 0);
  });
});

describe('private feeds account deletion and pruning', () => {
  it('allows DELETE FROM auth.users and prune_guests when user saved items from their own private feed, while blocking direct item delete', async () => {
    const privId = await ingestPrivate(OWNER, PRIV_URL, [sampleItem('k1', 'Saved Private Post')]);
    const itemId = await itemIdOf(privId, 'k1');
    await make.follow(OWNER, privId);
    await make.row('bookmarks', { user_id: OWNER, item_id: itemId });
    await make.row('likes', { user_id: OWNER, item_id: itemId });

    // Direct item delete is still blocked (NO ACTION -> 23503)
    assert.strictEqual((await rejection(db.exec(`delete from public.items where id = ${itemId}`))).code, '23503');

    // Deleting the owner succeeds atomically
    await db.exec(`delete from auth.users where id = '${OWNER}'`);
    assert.strictEqual(await countRows(db, `select 1 from public.feeds where id = '${privId}'`), 0);
    assert.strictEqual(await countRows(db, `select 1 from public.bookmarks where user_id = '${OWNER}'`), 0);
    assert.strictEqual(await countRows(db, `select 1 from public.likes where user_id = '${OWNER}'`), 0);

    // prune_guests succeeds for an idle old guest owning a private feed without saves/follows
    const guestPriv = await ingestPrivate(GUEST, 'https://guest.test/feed?token=1', [
      sampleItem('g1', 'Guest Private'),
    ]);
    await db.exec(`update auth.users set created_at = now() - interval '400 days' where id = '${GUEST}'`);
    assert.strictEqual(await service('prune_guests'), 1);
    assert.strictEqual(await countRows(db, `select 1 from public.feeds where id = '${guestPriv}'`), 0);
  });

  it('prunes only stale unfollowed private feeds without saved items', async () => {
    const stale = await ingestPrivate(OWNER, 'https://stale.test/feed?token=1', [sampleItem('s1', 'Stale')]);
    const recent = await ingestPrivate(OWNER, 'https://recent.test/feed?token=1', [sampleItem('r1', 'Recent')]);
    const followed = await ingestPrivate(OWNER, 'https://followed.test/feed?token=1', [sampleItem('f1', 'Followed')]);
    const saved = await ingestPrivate(OWNER, 'https://saved.test/feed?token=1', [sampleItem('v1', 'Saved')]);
    const savedItem = await itemIdOf(saved, 'v1');

    await db.exec(`
      update public.feeds set last_fetched_at = now() - interval '40 days' where id in ('${stale}', '${followed}', '${saved}', '${PUB_FEED}');
      update public.feeds set last_fetched_at = now() - interval '5 days' where id = '${recent}';
    `);
    await make.follow(OWNER, followed);
    await make.row('bookmarks', { user_id: OWNER, item_id: savedItem });

    await runCronJob(db, 'prune-private-feeds');

    const remaining = (await db.query<{ id: string }>('select id from public.feeds order by id')).rows.map((r) => r.id);
    assert.deepStrictEqual(remaining, [recent, followed, saved, PUB_FEED].sort());
  });
});
