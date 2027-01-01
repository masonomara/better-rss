import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { type Actor, as, createDb, resetData } from './harness.ts';

const USER = '00000000-0000-0000-0001-000000000001';
const reader: Actor = { role: 'authenticated', claims: { sub: USER, is_anonymous: true } };
const feedId = (n: number) => `00000000-0000-0000-0002-${String(n).padStart(12, '0')}`;

type Seed = { title: string; url?: string; siteUrl?: string; section?: string; description?: string; pinned?: boolean };

let db: PGlite;
let next = 1;

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`insert into auth.users (id, is_anonymous) values ('${USER}', true)`);
  next = 1;
});

const seed = async ({ title, url, siteUrl, section, description, pinned = true }: Seed) => {
  const n = next++;
  await db.query(
    `insert into public.feeds (id, url, site_url, title, section, description, explore_override) values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      feedId(n),
      url ?? `https://f${n}.test/feed`,
      siteUrl ?? null,
      title,
      section ?? null,
      description ?? null,
      pinned ? true : null,
    ],
  );
  return feedId(n);
};

const search = (query: string, limit = 20) =>
  as(db, reader, () =>
    db.query<{ id: string; title: string }>('select id, title from public.search_feeds($1, $2)', [query, limit]),
  ).then((result) => result.rows.map((row) => row.title));

describe('search_feeds', () => {
  it('matches the title, section and description', async () => {
    await seed({ title: 'The Verge' });
    await seed({ title: 'Plain', section: 'Quantum Computing' });
    await seed({ title: 'Other', description: 'Weekly notes on gardening' });
    assert.deepStrictEqual(await search('verge'), ['The Verge']);
    assert.deepStrictEqual(await search('quantum'), ['Plain']);
    assert.deepStrictEqual(await search('gardening'), ['Other']);
  });

  it('stems description words', async () => {
    await seed({ title: 'Sky', description: 'Reviews of telescopes and binoculars' });
    assert.deepStrictEqual(await search('telescope'), ['Sky']);
  });

  it('matches a site host prefix', async () => {
    await seed({ title: 'Times', siteUrl: 'https://www.nytimes.com/' });
    assert.deepStrictEqual(await search('nytimes.com'), ['Times']);
    assert.deepStrictEqual(await search('nyt'), ['Times']);
  });

  it('finds a title by a near match', async () => {
    await seed({ title: 'Stratechery' });
    assert.deepStrictEqual(await search('stratechry'), ['Stratechery']);
  });

  it('follows an admin title override at once', async () => {
    const id = await seed({ title: 'nyt | rss | top' });
    await db.exec(`update public.feeds set title_override = 'The New York Times' where id = '${id}'`);
    assert.deepStrictEqual(await search('york'), ['The New York Times']);
  });

  it('ranks a title match above a description match', async () => {
    await seed({ title: 'Cooking Notes', description: 'Recipes' });
    await seed({ title: 'Daily', description: 'A newsletter about cooking and travel' });
    assert.deepStrictEqual(await search('cooking'), ['Cooking Notes', 'Daily']);
  });

  it('breaks ties with follower counts', async () => {
    await seed({ title: 'Space Alpha' });
    await seed({ title: 'Space Beta' });
    await db.exec(`insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0001-000000000002', false)`);
    await db.exec(
      `insert into public.follows (user_id, feed_id) values ('00000000-0000-0000-0001-000000000002', '${feedId(2)}')`,
    );
    assert.deepStrictEqual(await search('space'), ['Space Beta', 'Space Alpha']);
  });

  it('treats % and _ as plain characters', async () => {
    await seed({ title: 'Alpha' });
    await seed({ title: 'Beta' });
    assert.deepStrictEqual(await search('%%'), []);
    assert.deepStrictEqual(await search('a%'), []);
    assert.deepStrictEqual(await search('__'), []);
    assert.deepStrictEqual(await search('al%a'), []);
  });

  it('returns nothing for a query under two characters', async () => {
    await seed({ title: 'Alpha' });
    assert.deepStrictEqual(await search('a'), []);
    assert.deepStrictEqual(await search('  '), []);
  });

  it('never raises on odd input', async () => {
    await seed({ title: 'Alpha' });
    for (const text of [`"unterminated`, `a & | ! b`, `(((`, `'; drop table feeds; --`, `:*`]) {
      await search(text);
    }
  });

  it('hides feeds the gate keeps out unless the caller follows them', async () => {
    const id = await seed({ title: 'Hidden Gem', pinned: false });
    assert.deepStrictEqual(await search('hidden'), []);
    await db.exec(`insert into public.follows (user_id, feed_id) values ('${USER}', '${id}')`);
    assert.deepStrictEqual(await search('hidden'), ['Hidden Gem']);
  });

  it('leaves out merged feeds', async () => {
    const target = await seed({ title: 'Target' });
    const old = await seed({ title: 'Old Name' });
    await db.exec(`update public.feeds set merged_into = '${target}' where id = '${old}'`);
    assert.deepStrictEqual(await search('old name'), []);
  });

  it('finds feeds through a topic name', async () => {
    const id = await seed({ title: 'Cosmos Weekly' });
    await db.exec(`insert into public.topics (slug, name, created_by) values ('astronomy', 'Astronomy', 'ai')`);
    await db.exec(`insert into public.feed_topics (feed_id, topic_id, source, weight)
      select '${id}', id, 'ai', 0.8 from public.topics where slug = 'astronomy'`);
    assert.deepStrictEqual(await search('astronomy'), ['Cosmos Weekly']);
  });

  it('honors the limit', async () => {
    for (let n = 0; n < 5; n++) await seed({ title: `Science ${n}` });
    assert.strictEqual((await search('science', 3)).length, 3);
  });
});

describe('search_topics', () => {
  const addTopic = async (slug: string, name: string) => {
    await db.query(`insert into public.topics (slug, name, status, created_by) values ($1, $2, 'active', 'admin')`, [
      slug,
      name,
    ]);
    const id = await seed({ title: `${name} feed` });
    await db.query(
      `insert into public.feed_topics (feed_id, topic_id, source, weight) select $1, id, 'admin', 1 from public.topics where slug = $2`,
      [id, slug],
    );
  };

  const topics = (query: string) =>
    as(db, reader, () => db.query<{ name: string }>('select name from public.search_topics($1)', [query])).then(
      (result) => result.rows.map((row) => row.name),
    );

  it('matches a name by substring or near match', async () => {
    await addTopic('web-development', 'Web Development');
    await addTopic('space', 'Space');
    assert.deepStrictEqual(await topics('web'), ['Web Development']);
    assert.deepStrictEqual(await topics('spce'), ['Space']);
  });

  it('lists only visible topics and ignores one-letter queries', async () => {
    await addTopic('space', 'Space');
    await db.exec(`update public.topics set status = 'rejected'`);
    assert.deepStrictEqual(await topics('space'), []);
    assert.deepStrictEqual(await topics('s'), []);
  });
});
