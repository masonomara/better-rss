import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, it } from 'node:test';
import { createDb, feedId, maker, resetData, signedIn, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const USER = userId(1);
const reader = signedIn(USER);

type Seed = { title: string; url?: string; siteUrl?: string; section?: string; description?: string; pinned?: boolean };

const db = await createDb();
const make = maker(db);
const rpc = pgliteRpc(db, reader);
let next = 1;

beforeEach(async () => {
  await resetData(db);
  await make.user({ id: USER });
  next = 1;
});

const seed = async ({ title, url, siteUrl, section, description, pinned = true }: Seed) => {
  const n = next++;
  return make.feed({
    id: feedId(n),
    url: url ?? `https://f${n}.test/feed`,
    site_url: siteUrl ?? null,
    title,
    section: section ?? null,
    description: description ?? null,
    explore_override: pinned ? true : null,
  });
};

const search = async (query: string, limit = 20) =>
  (await rpc('search_feeds', { p_query: query, p_limit: limit })).map((row) => row.title);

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
    await make.user({ id: userId(2), is_anonymous: false });
    await make.follow(userId(2), feedId(2));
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
    await make.follow(USER, id);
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
    const topic = randomUUID();
    await make.row('topics', { id: topic, slug: 'astronomy', name: 'Astronomy', created_by: 'ai' });
    await make.row('feed_topics', { feed_id: id, topic_id: topic, source: 'ai', weight: 0.8 });
    assert.deepStrictEqual(await search('astronomy'), ['Cosmos Weekly']);
  });

  it('honors the limit', async () => {
    for (let n = 0; n < 5; n++) await seed({ title: `Science ${n}` });
    assert.strictEqual((await search('science', 3)).length, 3);
  });
});

describe('search_topics', () => {
  const addTopic = async (slug: string, name: string) => {
    const topic = randomUUID();
    await make.row('topics', { id: topic, slug, name, status: 'active', created_by: 'admin' });
    const id = await seed({ title: `${name} feed` });
    await make.row('feed_topics', { feed_id: id, topic_id: topic, source: 'admin', weight: 1 });
  };

  const topics = async (query: string) => (await rpc('search_topics', { p_query: query })).map((row) => row.name);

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
