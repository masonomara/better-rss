import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, resetData, type Actor } from './harness.ts';

const USER = '00000000-0000-0000-0001-000000000001';
const reader: Actor = { role: 'authenticated', claims: { sub: USER, is_anonymous: true } };
const feedId = (n: number) => `00000000-0000-0000-0002-${String(n).padStart(12, '0')}`;

type Seed = { title: string; url?: string; siteUrl?: string; section?: string; description?: string; pinned?: boolean };

let db: PGlite;
let next = 1;

beforeAll(async () => {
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
    [feedId(n), url ?? `https://f${n}.test/feed`, siteUrl ?? null, title, section ?? null, description ?? null, pinned ? true : null],
  );
  return feedId(n);
};

const search = (query: string, limit = 20) =>
  as(db, reader, () => db.query<{ id: string; title: string }>('select id, title from public.search_feeds($1, $2)', [query, limit])).then((result) => result.rows.map((row) => row.title));

describe('search_feeds', () => {
  it('matches the title, section and description', async () => {
    await seed({ title: 'The Verge' });
    await seed({ title: 'Plain', section: 'Quantum Computing' });
    await seed({ title: 'Other', description: 'Weekly notes on gardening' });
    expect(await search('verge')).toEqual(['The Verge']);
    expect(await search('quantum')).toEqual(['Plain']);
    expect(await search('gardening')).toEqual(['Other']);
  });

  it('stems description words', async () => {
    await seed({ title: 'Sky', description: 'Reviews of telescopes and binoculars' });
    expect(await search('telescope')).toEqual(['Sky']);
  });

  it('matches a site host prefix', async () => {
    await seed({ title: 'Times', siteUrl: 'https://www.nytimes.com/' });
    expect(await search('nytimes.com')).toEqual(['Times']);
    expect(await search('nyt')).toEqual(['Times']);
  });

  it('finds a title by a near match', async () => {
    await seed({ title: 'Stratechery' });
    expect(await search('stratechry')).toEqual(['Stratechery']);
  });

  it('follows an admin title override at once', async () => {
    const id = await seed({ title: 'nyt | rss | top' });
    await db.exec(`update public.feeds set title_override = 'The New York Times' where id = '${id}'`);
    expect(await search('york')).toEqual(['The New York Times']);
  });

  it('ranks a title match above a description match', async () => {
    await seed({ title: 'Cooking Notes', description: 'Recipes' });
    await seed({ title: 'Daily', description: 'A newsletter about cooking and travel' });
    expect(await search('cooking')).toEqual(['Cooking Notes', 'Daily']);
  });

  it('breaks ties with follower counts', async () => {
    await seed({ title: 'Space Alpha' });
    await seed({ title: 'Space Beta' });
    await db.exec(`insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0001-000000000002', false)`);
    await db.exec(`insert into public.follows (user_id, feed_id) values ('00000000-0000-0000-0001-000000000002', '${feedId(2)}')`);
    expect(await search('space')).toEqual(['Space Beta', 'Space Alpha']);
  });

  it('treats % and _ as plain characters', async () => {
    await seed({ title: 'Alpha' });
    await seed({ title: 'Beta' });
    expect(await search('%%')).toEqual([]);
    expect(await search('a%')).toEqual([]);
    expect(await search('__')).toEqual([]);
    expect(await search('al%a')).toEqual([]);
  });

  it('returns nothing for a query under two characters', async () => {
    await seed({ title: 'Alpha' });
    expect(await search('a')).toEqual([]);
    expect(await search('  ')).toEqual([]);
  });

  it('never raises on odd input', async () => {
    await seed({ title: 'Alpha' });
    for (const text of [`"unterminated`, `a & | ! b`, `(((`, `'; drop table feeds; --`, `:*`]) {
      await search(text);
    }
  });

  it('hides feeds the gate keeps out unless the caller follows them', async () => {
    const id = await seed({ title: 'Hidden Gem', pinned: false });
    expect(await search('hidden')).toEqual([]);
    await db.exec(`insert into public.follows (user_id, feed_id) values ('${USER}', '${id}')`);
    expect(await search('hidden')).toEqual(['Hidden Gem']);
  });

  it('leaves out merged feeds', async () => {
    const target = await seed({ title: 'Target' });
    const old = await seed({ title: 'Old Name' });
    await db.exec(`update public.feeds set merged_into = '${target}' where id = '${old}'`);
    expect(await search('old name')).toEqual([]);
  });

  it('finds feeds through a topic name', async () => {
    const id = await seed({ title: 'Cosmos Weekly' });
    await db.exec(`insert into public.topics (slug, name, created_by) values ('astronomy', 'Astronomy', 'ai')`);
    await db.exec(`insert into public.feed_topics (feed_id, topic_id, source, weight)
      select '${id}', id, 'ai', 0.8 from public.topics where slug = 'astronomy'`);
    expect(await search('astronomy')).toEqual(['Cosmos Weekly']);
  });

  it('honors the limit', async () => {
    for (let n = 0; n < 5; n++) await seed({ title: `Science ${n}` });
    expect(await search('science', 3)).toHaveLength(3);
  });
});

describe('search_topics', () => {
  const addTopic = async (slug: string, name: string) => {
    await db.query(`insert into public.topics (slug, name, status, created_by) values ($1, $2, 'active', 'admin')`, [slug, name]);
    const id = await seed({ title: `${name} feed` });
    await db.query(`insert into public.feed_topics (feed_id, topic_id, source, weight) select $1, id, 'admin', 1 from public.topics where slug = $2`, [id, slug]);
  };

  const topics = (query: string) =>
    as(db, reader, () => db.query<{ name: string }>('select name from public.search_topics($1)', [query])).then((result) => result.rows.map((row) => row.name));

  it('matches a name by substring or near match', async () => {
    await addTopic('web-development', 'Web Development');
    await addTopic('space', 'Space');
    expect(await topics('web')).toEqual(['Web Development']);
    expect(await topics('spce')).toEqual(['Space']);
  });

  it('lists only visible topics and ignores one-letter queries', async () => {
    await addTopic('space', 'Space');
    await db.exec(`update public.topics set status = 'rejected'`);
    expect(await topics('space')).toEqual([]);
    expect(await topics('s')).toEqual([]);
  });
});
