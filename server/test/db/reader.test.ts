import type { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import { as, createDb, rejection, resetData } from './harness.ts';

const FEED = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const USER = '11111111-1111-1111-1111-111111111111';

type Source = {
  url: string;
  kind: string;
  mode: string;
  cached_ok: boolean | null;
  cached_html: string | null;
  cached_words: number | null;
};

let db: PGlite;
let itemId: number;
let seededRules: { host: string; mode: string }[];

const source = async (id: number, userId = USER) => {
  const result = await as(db, { role: 'service_role' }, () =>
    db.query<Source>('select url, kind, mode, cached_ok, cached_html, cached_words from public.article_source($1, $2)', [id, userId]),
  );
  return result.rows[0];
};

const record = (id: number, result: object) =>
  as(db, { role: 'service_role' }, () => db.query('select public.record_extraction($1, $2)', [id, JSON.stringify(result)]));

before(async () => {
  db = await createDb();
  seededRules = (await db.query<{ host: string; mode: string }>('select host, mode::text from private.site_rules order by host')).rows;
});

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
  it('seeds full-text feed rules for marginalrevolution.com and ycombinator.com', () => {
    assert.deepStrictEqual(seededRules, [
      { host: 'marginalrevolution.com', mode: 'feed' },
      { host: 'ycombinator.com', mode: 'feed' },
    ]);
  });

  it('rejects hosts with www. or uppercase', async () => {
    assert.strictEqual((await rejection(db.exec(`insert into private.site_rules (host, mode) values ('www.a.test', 'browser')`))).code, '23514');
    assert.strictEqual((await rejection(db.exec(`insert into private.site_rules (host, mode) values ('A.test', 'browser')`))).code, '23514');
  });
});

describe('article_source', () => {
  it('defaults to auto with no cache', async () => {
    assert.partialDeepStrictEqual(await source(itemId), { url: 'https://www.Example.com/a?x=1', kind: 'article', mode: 'auto', cached_ok: null });
  });

  it('matches a rule on the bare, lowercased host', async () => {
    await db.exec(`insert into private.site_rules (host, mode) values ('example.com', 'browser')`);
    assert.strictEqual((await source(itemId))?.mode, 'browser');
  });

  it('returns feed mode for seeded full-text hosts', async () => {
    await db.exec(`insert into private.site_rules (host, mode) values ('marginalrevolution.com', 'feed')`);
    await db.exec(`update public.items set url = 'https://marginalrevolution.com/marginalrevolution/2026/12/post.html' where id = ${itemId}`);
    assert.strictEqual((await source(itemId))?.mode, 'feed');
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
    assert.partialDeepStrictEqual(await source(itemId), { cached_ok: true, cached_html: '<p>full</p>', cached_words: 400 });
  });

  it('refuses a success without html', async () => {
    assert.strictEqual((await rejection(record(itemId, { ok: true }))).code, '23514');
  });
});

describe('allow_article', () => {
  const allow = async (ip: string | null) => {
    const result = await as(db, { role: 'service_role' }, () =>
      db.query<{ allow_article: boolean }>('select public.allow_article($1, $2::inet)', [USER, ip]),
    );
    return result.rows[0]?.allow_article;
  };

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
    await record(itemId, { ok: false, reason: 'http' });
    await db.exec(`update private.extractions set extracted_at = now() - interval '2 days'`);
    await db.exec(`delete from private.extractions
      where (ok and extracted_at < now() - interval '30 days') or (not ok and extracted_at < now() - interval '1 day')`);
    assert.strictEqual((await db.query('select 1 from private.extractions')).rows.length, 0);
  });
});

describe('access', () => {
  for (const call of [
    `article_source(1, '${USER}')`,
    `record_extraction(1, '{}')`,
    `allow_article('${USER}', null)`,
    'videos_missing_duration(1)',
    `record_durations('[]')`,
  ]) {
    it(`keeps ${call} from anon and authenticated`, async () => {
      for (const actor of [{ role: 'anon' } as const, { role: 'authenticated', claims: { sub: USER, is_anonymous: true } } as const]) {
        assert.strictEqual((await rejection(as(db, actor, () => db.query(`select public.${call}`)))).code, '42501');
      }
    });
  }
});

describe('durations', () => {
  it('lists recent video items without a duration and fills them once', async () => {
    await db.exec(`
      insert into public.feeds (id, url, title, kind) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'https://www.youtube.com/feeds/videos.xml?channel_id=x', 'Tube', 'video');
      insert into public.items (feed_id, item_key, url, title, first_seen_at, sort_at) values
        ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'v1', 'https://www.youtube.com/watch?v=a', 'A', now(), now()),
        ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'v2', 'https://www.youtube.com/watch?v=b', 'B', now() - interval '8 days', now());
    `);
    const missing = await as(db, { role: 'service_role' }, () =>
      db.query<{ id: number; url: string }>('select id, url from public.videos_missing_duration(50)'),
    );
    assert.deepStrictEqual(missing.rows.map((row) => row.url), ['https://www.youtube.com/watch?v=a']);
    const id = missing.rows[0]?.id ?? 0;
    await as(db, { role: 'service_role' }, () => db.query('select public.record_durations($1)', [JSON.stringify([{ id, duration_s: 253 }])]));
    await as(db, { role: 'service_role' }, () => db.query('select public.record_durations($1)', [JSON.stringify([{ id, duration_s: 9 }])]));
    const row = await db.query<{ duration_s: number }>('select duration_s from public.items where id = $1', [id]);
    assert.deepStrictEqual(row.rows, [{ duration_s: 253 }]);
  });
});
