import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, rejection, resetData } from './harness.ts';

const USER = '11111111-1111-1111-1111-111111111111';
const FEED = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const user: Actor = { role: 'authenticated', claims: { sub: USER, is_anonymous: true } };
const service: Actor = { role: 'service_role' };

let db: PGlite;

const importFeeds = (feeds: object[]) =>
  as(db, user, () =>
    db.query<{ import_opml: { followed: number; queued: number } }>('select public.import_opml($1)', [
      JSON.stringify(feeds),
    ]),
  );

const status = async () =>
  (
    await as(db, user, () =>
      db.query<{ queued: number; followed: number; no_feed: number; failed: number; unresolved: string[] }>(
        'select * from public.get_import_status()',
      ),
    )
  ).rows[0];

const claim = async (limit = 10) =>
  (
    await as(db, service, () =>
      db.query<{ id: number; url: string; tag: string | null }>('select * from public.claim_imports($1)', [limit]),
    )
  ).rows;

const finish = (id: number, outcome: string, feed: string | null) =>
  as(db, service, () => db.query('select public.finish_import($1, $2, $3)', [id, outcome, feed]));

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into auth.users (id, is_anonymous) values ('${USER}', true);
    insert into public.feeds (id, url, title) values ('${FEED}', 'https://known.test/feed', 'Known');
  `);
});

describe('import_opml', () => {
  it('follows and tags a known feed and queues an unknown one', async () => {
    const result = await importFeeds([
      { url: 'https://known.test/feed', title: 'Known', tag: 'Tech' },
      { url: 'https://new.test/', title: 'New', tag: 'Tech' },
      { url: 'feed://bad.test/', title: 'Bad', tag: null },
    ]);
    assert.deepStrictEqual(result.rows[0]?.import_opml, { followed: 1, queued: 1 });
    const follows = await db.query('select 1 from public.follows where user_id = $1', [USER]);
    assert.strictEqual(follows.rows.length, 1);
    const tags = await db.query<{ name: string }>(
      'select t.name from public.feed_tags ft join public.tags t on t.id = ft.tag_id',
    );
    assert.deepStrictEqual(tags.rows, [{ name: 'Tech' }]);
    assert.partialDeepStrictEqual(await status(), { queued: 1, followed: 0 });
  });

  it('rejects more than 1,000 feeds', async () => {
    const feeds = Array.from({ length: 1001 }, (_, i) => ({ url: `https://x${i}.test/` }));
    assert.strictEqual((await rejection(importFeeds(feeds))).code, '22023');
  });

  it('is closed to anon', async () => {
    const failure = await rejection(as(db, { role: 'anon' }, () => db.query(`select public.import_opml('[]')`)));
    assert.strictEqual(failure.code, '42501');
  });
});

describe('the importer queue', () => {
  it('follows and tags on success', async () => {
    await importFeeds([{ url: 'https://new.test/', title: 'New', tag: 'News' }]);
    const [row] = await claim();
    assert.partialDeepStrictEqual(row, { url: 'https://new.test/', tag: 'News' });
    await finish(row?.id ?? 0, 'followed', FEED);
    assert.partialDeepStrictEqual(await status(), { queued: 0, followed: 1 });
    const tags = await db.query<{ name: string }>(
      'select t.name from public.feed_tags ft join public.tags t on t.id = ft.tag_id',
    );
    assert.deepStrictEqual(tags.rows, [{ name: 'News' }]);
  });

  it('does not hand a claimed row out twice', async () => {
    await importFeeds([{ url: 'https://new.test/' }]);
    assert.strictEqual((await claim()).length, 1);
    assert.strictEqual((await claim()).length, 0);
  });

  it('retries an error, then gives up after three attempts', async () => {
    await importFeeds([{ url: 'https://new.test/' }]);
    for (let attempt = 1; attempt <= 3; attempt++) {
      const [row] = await claim();
      assert.notStrictEqual(row, undefined);
      await finish(row?.id ?? 0, 'error', null);
    }
    assert.strictEqual((await claim()).length, 0);
    assert.partialDeepStrictEqual(await status(), { failed: 1, unresolved: ['https://new.test/'] });
  });

  it('records no_feed at once and clears the report when dismissed', async () => {
    await importFeeds([{ url: 'https://new.test/' }]);
    const [row] = await claim();
    await finish(row?.id ?? 0, 'no_feed', null);
    assert.partialDeepStrictEqual(await status(), { no_feed: 1 });
    await as(db, user, () => db.query('select public.dismiss_import_report()'));
    assert.partialDeepStrictEqual(await status(), { no_feed: 0, unresolved: [] });
  });

  it('keeps the queue RPCs from users', async () => {
    assert.strictEqual(
      (await rejection(as(db, user, () => db.query('select * from public.claim_imports(1)')))).code,
      '42501',
    );
    assert.strictEqual(
      (await rejection(as(db, user, () => db.query(`select public.finish_import(1, 'followed', null)`)))).code,
      '42501',
    );
  });

  it('isolates import status and dismissal per user', async () => {
    const OTHER = '22222222-2222-2222-2222-222222222222';
    const other: Actor = { role: 'authenticated', claims: { sub: OTHER, is_anonymous: true } };
    await db.exec(`
      insert into auth.users (id, is_anonymous) values ('${OTHER}', true);
      insert into private.import_queue (user_id, url, status) values
        ('${USER}', 'https://u-failed.test/', 'failed'),
        ('${OTHER}', 'https://o-failed.test/', 'no_feed');
    `);
    assert.partialDeepStrictEqual(await status(), { failed: 1, no_feed: 0, unresolved: ['https://u-failed.test/'] });
    const otherStatus = (
      await as(db, other, () =>
        db.query<{ no_feed: number; failed: number; unresolved: string[] }>(
          'select no_feed, failed, unresolved from public.get_import_status()',
        ),
      )
    ).rows[0];
    assert.deepStrictEqual(otherStatus, { no_feed: 1, failed: 0, unresolved: ['https://o-failed.test/'] });

    await as(db, user, () => db.query('select public.dismiss_import_report()'));
    assert.partialDeepStrictEqual(await status(), { failed: 0, unresolved: [] });
    const otherAfter = (
      await as(db, other, () =>
        db.query<{ no_feed: number; unresolved: string[] }>(
          'select no_feed, unresolved from public.get_import_status()',
        ),
      )
    ).rows[0];
    assert.deepStrictEqual(otherAfter, { no_feed: 1, unresolved: ['https://o-failed.test/'] });
  });
});
