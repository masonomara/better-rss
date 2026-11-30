import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, rejection, resetData } from './harness.ts';

const KEEP = '33333333-3333-3333-3333-333333333333';
const DROP = '44444444-4444-4444-4444-444444444444';
const FEED_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FEED_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const RECIPES = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

const script = readFileSync(new URL('../../../../scripts/merge-accounts.sql', import.meta.url), 'utf8');
const run = (sql: string) => sql.replaceAll('<KEEP_ID>', KEEP).replaceAll('<DROP_ID>', DROP);
const committed = (sql: string) => run(sql).replace(/^rollback;$/m, 'commit;');

let db: PGlite;

const rows = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

beforeAll(async () => {
  db = await createDb();
  await db.exec(`
    alter table auth.users add column raw_app_meta_data jsonb not null default '{}';
    create table auth.identities (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users on delete cascade,
      provider text not null,
      provider_id text not null,
      unique (provider_id, provider)
    );
  `);
});

beforeEach(async () => {
  await resetData(db);
  await db.exec(`
    insert into auth.users (id, email, raw_app_meta_data) values
      ('${KEEP}', 'me@test.dev', '{"provider":"google","providers":["google"]}'),
      ('${DROP}', 'relay@privaterelay.appleid.com', '{"provider":"apple","providers":["apple"]}');
    insert into auth.identities (user_id, provider, provider_id) values ('${KEEP}', 'google', 'g-1'), ('${DROP}', 'apple', 'a-1');
    insert into public.feeds (id, url, title) values ('${FEED_A}', 'https://a.test/feed', 'A'), ('${FEED_B}', 'https://b.test/feed', 'B');
    insert into public.items (id, feed_id, item_key, url, title, first_seen_at, sort_at)
      overriding system value values (1, '${FEED_A}', 'g1', 'https://a.test/1', 'One', now(), now()),
                                     (2, '${FEED_A}', 'g2', 'https://a.test/2', 'Two', now(), now());
    insert into public.follows (user_id, feed_id) values ('${KEEP}', '${FEED_A}'), ('${DROP}', '${FEED_A}'), ('${DROP}', '${FEED_B}');
    insert into public.collections (id, user_id, name) values ('${RECIPES}', '${DROP}', 'Recipes');
    insert into public.bookmarks (user_id, item_id) values ('${KEEP}', 1);
    insert into public.bookmarks (user_id, item_id, collection_id) values ('${DROP}', 1, '${RECIPES}'), ('${DROP}', 2, '${RECIPES}');
    insert into public.likes (user_id, item_id) values ('${DROP}', 2);
    insert into public.tags (user_id, name) values ('${DROP}', 'News');
    insert into public.feed_tags (user_id, feed_id, tag_id) select '${DROP}', '${FEED_B}', id from public.tags where user_id = '${DROP}';
    insert into public.profiles (user_id, username) values ('${DROP}', 'mason');
    insert into public.preferences (user_id, font, word_spacing) values ('${DROP}', 'georgia', 3);
    select vault.create_secret('apple-refresh', 'apple_refresh:${DROP}');
  `);
});

describe('scripts/merge-accounts.sql', () => {
  it('explains which ids to fill in when run unedited', async () => {
    const failure = await rejection(db.exec(script));
    await db.exec('rollback');
    expect(failure.message).toContain('Replace <KEEP_ID> and <DROP_ID>');
  });

  it('is a dry run as written: it rolls back', async () => {
    await db.exec(run(script));
    expect(await rows('select id from auth.users where id = $1', [DROP])).toHaveLength(1);
    expect(await rows('select 1 from public.collections where user_id = $1', [KEEP])).toHaveLength(0);
  });

  it('moves the library onto the kept account and deletes the other', async () => {
    await db.exec(committed(script));

    expect(await rows('select id from auth.users where id = $1', [DROP])).toHaveLength(0);
    const follows = await rows<{ feed_id: string }>('select feed_id from public.follows where user_id = $1 order by feed_id', [KEEP]);
    expect(follows.map((r) => r.feed_id)).toEqual([FEED_A, FEED_B]);

    const collections = await rows<{ id: string; name: string }>('select id, name from public.collections where user_id = $1', [KEEP]);
    expect(collections.map((c) => c.name)).toEqual(['Recipes']);
    const bookmarks = await rows<{ item_id: number; collection_id: string | null }>(
      'select item_id, collection_id from public.bookmarks where user_id = $1 order by item_id',
      [KEEP],
    );
    expect(bookmarks).toEqual([
      { item_id: 1, collection_id: collections[0]?.id },
      { item_id: 2, collection_id: collections[0]?.id },
    ]);

    expect(await rows('select item_id from public.likes where user_id = $1', [KEEP])).toEqual([{ item_id: 2 }]);
    expect(await rows('select feed_id from public.feed_tags where user_id = $1', [KEEP])).toEqual([{ feed_id: FEED_B }]);
    expect(await rows('select username from public.profiles where user_id = $1', [KEEP])).toEqual([{ username: 'mason' }]);
    expect(await rows('select font, word_spacing from public.preferences where user_id = $1', [KEEP])).toEqual([{ font: 'georgia', word_spacing: 3 }]);
  });

  it('lets both providers sign in to the kept account', async () => {
    await db.exec(committed(script));
    const identities = await rows<{ provider: string }>('select provider from auth.identities where user_id = $1 order by provider', [KEEP]);
    expect(identities.map((i) => i.provider)).toEqual(['apple', 'google']);
    const meta = await rows<{ providers: string[] }>(`select raw_app_meta_data->'providers' as providers from auth.users where id = $1`, [KEEP]);
    expect(meta[0]?.providers).toEqual(['apple', 'google']);
    expect(await rows('select name from vault.secrets order by name')).toEqual([{ name: `apple_refresh:${KEEP}` }]);
  });

  it('keeps the kept account profile and settings when both have them', async () => {
    await db.exec(`
      insert into public.profiles (user_id, username) values ('${KEEP}', 'mason_g');
      insert into public.preferences (user_id, font) values ('${KEEP}', 'sf');
    `);
    await db.exec(committed(script));
    expect(await rows('select username from public.profiles where user_id = $1', [KEEP])).toEqual([{ username: 'mason_g' }]);
    expect(await rows('select font from public.preferences where user_id = $1', [KEEP])).toEqual([{ font: 'sf' }]);
  });
});
