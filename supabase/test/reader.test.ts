import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { articleStore } from '../../packages/feeds/src/article.ts';
import { as, createDb, feedId, rejection, resetData, runCronJob, SERVICE, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const FEED = feedId(1);
const USER = userId(1);

type Source = {
  url: string;
  kind: string;
  mode: string;
  cached_ok: boolean | null;
  cached_html: string | null;
  cached_words: number | null;
};

const db = await createDb();
// The api function's own store, so these tests cover its calls too.
const store = articleStore(pgliteRpc(db));
let itemId: number;

const source = async (id: number, userId = USER) => {
  const result = await as(db, SERVICE, () =>
    db.query<Source>(
      'select url, kind, mode, cached_ok, cached_html, cached_words from public.article_source($1, $2)',
      [id, userId],
    ),
  );
  return result.rows[0];
};

const record = (id: number, result: object) =>
  as(db, SERVICE, () => db.query('select public.record_extraction($1, $2)', [id, JSON.stringify(result)]));

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into auth.users (id, is_anonymous) values ('${USER}', true);
    insert into public.feeds (id, url, title) values ('${FEED}', 'https://www.example.com/feed', 'Example');
    insert into public.items (feed_id, item_key, url, title, content_html, first_seen_at, sort_at)
    values ('${FEED}', 'one', 'https://www.Example.com/a?x=1', 'One', '<p>short</p>', now(), now());
  `);
  itemId = (await db.query<{ id: number }>('select id from public.items')).rows[0]?.id ?? 0;
});

describe('site_rules', () => {
  it('rejects hosts with www. or uppercase', async () => {
    assert.strictEqual(
      (await rejection(db.exec(`insert into private.site_rules (host, mode) values ('www.a.test', 'browser')`))).code,
      '23514',
    );
    assert.strictEqual(
      (await rejection(db.exec(`insert into private.site_rules (host, mode) values ('A.test', 'browser')`))).code,
      '23514',
    );
  });
});

describe('article_source', () => {
  it('defaults to auto with no cache', async () => {
    assert.partialDeepStrictEqual(await source(itemId), {
      url: 'https://www.Example.com/a?x=1',
      kind: 'article',
      mode: 'auto',
      cached_ok: null,
    });
  });

  it('matches a rule on the bare, lowercased host', async () => {
    await db.exec(`insert into private.site_rules (host, mode) values ('example.com', 'browser')`);
    assert.strictEqual((await source(itemId))?.mode, 'browser');
  });

  it('returns nothing for an unknown item', async () => {
    assert.strictEqual(await source(itemId + 99), undefined);
  });
});

describe('record_extraction', () => {
  it('inserts then replaces the cached result', async () => {
    await record(itemId, { ok: false, reason: 'http' });
    assert.partialDeepStrictEqual(await source(itemId), { cached_ok: false, cached_html: null });
    await record(itemId, { ok: true, html: '<p>full</p>', words: 400, link_density: 0.1, score: 0.9, ms: 120 });
    assert.partialDeepStrictEqual(await source(itemId), {
      cached_ok: true,
      cached_html: '<p>full</p>',
      cached_words: 400,
    });
  });

  it('refuses a success without html', async () => {
    assert.strictEqual((await rejection(record(itemId, { ok: true }))).code, '23514');
  });

  it('round-trips through the article store', async () => {
    const extraction = {
      ok: true,
      html: '<p>full</p>',
      words: 400,
      link_density: 0.1,
      score: 0.9,
      ms: 120,
      reason: null,
    };
    assert.partialDeepStrictEqual(await store.source(itemId, USER), { mode: 'auto', cached: null });
    await store.record(itemId, extraction);
    assert.partialDeepStrictEqual(await store.source(itemId, USER), {
      url: 'https://www.Example.com/a?x=1',
      kind: 'article',
      contentHtml: '<p>short</p>',
      cached: { ok: true, html: '<p>full</p>', words: 400, score: 0.9 },
    });
    assert.strictEqual(await store.source(itemId + 99, USER), null);
  });
});

describe('allow_article', () => {
  const allow = (ip: string | null) => store.allow(USER, ip);

  it('allows 120 an hour per user, then refuses', async () => {
    await db.exec(`insert into private.article_log (user_id, at) select '${USER}', now() from generate_series(1, 119)`);
    assert.strictEqual(await allow(null), true);
    assert.strictEqual(await allow(null), false);
  });

  it('caps one IP at 600 an hour across users', async () => {
    await db.exec(`insert into private.article_log (user_id, ip, at)
      select gen_random_uuid(), '10.0.0.1', now() from generate_series(1, 600)`);
    assert.strictEqual(await allow('10.0.0.1'), false);
    assert.strictEqual(await allow('10.0.0.2'), true);
  });
});

describe('prune', () => {
  it('drops successes after 30 days and failures after a day', async () => {
    const remainingAfter = async (result: object, age: string) => {
      await record(itemId, result);
      await db.exec(`update private.extractions set extracted_at = now() - interval '${age}'`);
      await runCronJob(db, 'prune-extractions');
      return (await db.query('select 1 from private.extractions')).rows.length;
    };
    const success = { ok: true, html: '<p>full</p>', words: 400, link_density: 0.1, score: 0.9, ms: 120 };
    const failure = { ok: false, reason: 'http' };

    assert.strictEqual(await remainingAfter(success, '29 days'), 1);
    assert.strictEqual(await remainingAfter(success, '31 days'), 0);
    assert.strictEqual(await remainingAfter(failure, '1 hour'), 1);
    assert.strictEqual(await remainingAfter(failure, '2 days'), 0);
  });
});
