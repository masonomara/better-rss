import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDb, rejection } from './harness.ts';

const GUEST = '11111111-1111-1111-1111-111111111111';
const ACCOUNT = '22222222-2222-2222-2222-222222222222';
const FEED_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FEED_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

let db: PGlite;
const count = async (table: string) => {
  const result = await db.query<{ n: number }>(`select count(*)::int as n from ${table}`);
  return result.rows[0]?.n;
};

before(async () => {
  db = await createDb();
  await db.exec(`
    insert into auth.users (id, email, is_anonymous) values
      ('${GUEST}', null, true), ('${ACCOUNT}', 'b@test.dev', false);
    insert into public.feeds (id, url, title) values
      ('${FEED_A}', 'https://example.com/feed', 'Example'),
      ('${FEED_B}', 'https://other.test/feed', 'Other');
    insert into public.items (feed_id, item_key, first_seen_at, sort_at)
      values ('${FEED_A}', 'g:1', now(), now());
    insert into public.feed_aliases (url, feed_id) values ('https://alias.test', '${FEED_A}');
    insert into public.follows (user_id, feed_id) values ('${GUEST}', '${FEED_A}'), ('${ACCOUNT}', '${FEED_B}');
  `);
});

describe('catalog access', () => {
  it('lets anon read feeds and items', async () => {
    await as(db, { role: 'anon' }, async () => {
      assert.strictEqual(await count('public.feeds'), 2);
      assert.strictEqual(await count('public.items'), 1);
    });
  });

  for (const role of ['anon', 'authenticated'] as const) {
    it(`stops ${role} writing the catalog`, async () => {
      const actor =
        role === 'anon' ? ({ role } as const) : ({ role, claims: { sub: GUEST, is_anonymous: true } } as const);
      await as(db, actor, async () => {
        const insertFeed = await rejection(
          db.exec(`insert into public.feeds (url, title) values ('https://x.test', 'x')`),
        );
        assert.strictEqual(insertFeed.code, '42501');
        const updateFeed = await rejection(db.exec(`update public.feeds set title = 'hacked'`));
        assert.strictEqual(updateFeed.code, '42501');
        const deleteItems = await rejection(db.exec(`delete from public.items`));
        assert.strictEqual(deleteItems.code, '42501');
      });
    });
  }

  it('hides feed_aliases from anon and authenticated', async () => {
    await as(db, { role: 'anon' }, async () => {
      assert.strictEqual((await rejection(db.exec('select * from public.feed_aliases'))).code, '42501');
    });
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      assert.strictEqual((await rejection(db.exec('select * from public.feed_aliases'))).code, '42501');
    });
  });
});

describe('library isolation', () => {
  it('shows a guest only their own follows', async () => {
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      assert.strictEqual(await count('public.follows'), 1);
    });
  });

  it('rejects writes on behalf of another user', async () => {
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      const result = await rejection(
        db.exec(`insert into public.follows (user_id, feed_id) values ('${ACCOUNT}', '${FEED_A}')`),
      );
      assert.match(result.message, /row-level security/);
    });
  });

  it('defaults user_id to the caller', async () => {
    await as(db, { role: 'authenticated', claims: { sub: ACCOUNT, is_anonymous: false } }, async () => {
      await db.exec(`insert into public.follows (feed_id) values ('${FEED_A}')`);
      assert.strictEqual(await count('public.follows'), 2);
      await db.exec(`delete from public.follows where feed_id = '${FEED_A}'`);
    });
  });

  it('gives anon no access to follows', async () => {
    await as(db, { role: 'anon' }, async () => {
      assert.strictEqual((await rejection(db.exec('select * from public.follows'))).code, '42501');
    });
  });
});

describe('function surface', () => {
  const calls = [
    `select public.find_feed('x')`,
    `select public.claim_due_feeds(1)`,
    `select public.record_fetch('${FEED_A}', '{}'::jsonb)`,
    `select public.move_feed_url('${FEED_A}', 'https://x.test')`,
    `select public.allow_discover('${GUEST}', null)`,
    `select public.note_requested_domain('x.test')`,
    `select public.log_worker_run('{}'::jsonb)`,
    `select public.ingest_feed('{}'::jsonb, '[]'::jsonb)`,
    `select public.store_apple_refresh_token('${GUEST}', 't')`,
    `select public.read_apple_refresh_token('${GUEST}')`,
    `select * from public.claim_untagged_feeds(1)`,
    `select * from public.topic_names()`,
    `select public.record_tagging('${FEED_A}', '{}'::jsonb)`,
    `select public.prune_guests()`,
    `select public.delete_apple_refresh_token('${GUEST}')`,
  ];

  for (const sql of calls) {
    it(`is service-role only: ${sql}`, async () => {
      await as(db, { role: 'anon' }, async () => {
        assert.strictEqual((await rejection(db.exec(sql))).code, '42501');
      });
      await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
        assert.strictEqual((await rejection(db.exec(sql))).code, '42501');
      });
    });
  }

  it('keeps guest RPCs away from anon', async () => {
    await as(db, { role: 'anon' }, async () => {
      assert.strictEqual((await rejection(db.exec('select public.create_merge_token()'))).code, '42501');
      assert.strictEqual((await rejection(db.exec(`select public.merge_guest('${GUEST}')`))).code, '42501');
    });
  });

  for (const sql of [
    `select * from public.get_saved('bookmarks')`,
    'select * from public.get_follows()',
    'select public.request_refresh()',
  ]) {
    it(`keeps ${sql} away from anon`, async () => {
      await as(db, { role: 'anon' }, async () => {
        assert.strictEqual((await rejection(db.exec(sql))).code, '42501');
      });
    });
  }

  it('lets anon read the timeline and the reader', async () => {
    await as(db, { role: 'anon' }, async () => {
      await db.exec('select * from public.get_timeline()');
      await db.exec('select * from public.get_reader(1)');
      await db.exec('select * from public.feeds_public');
      await db.exec('select * from public.item_cards');
    });
  });

  it('hides requested_domains from anon and authenticated', async () => {
    await as(db, { role: 'anon' }, async () => {
      assert.strictEqual((await rejection(db.exec('select * from public.requested_domains'))).code, '42501');
    });
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      assert.strictEqual((await rejection(db.exec('select * from public.requested_domains'))).code, '42501');
    });
  });

  it('keeps saves closed to anon and lets a user move a bookmark but not hand it to someone else', async () => {
    await as(db, { role: 'anon' }, async () => {
      assert.strictEqual((await rejection(db.exec('select * from public.bookmarks'))).code, '42501');
    });
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      await db.exec(`update public.bookmarks set collection_id = null, created_at = now()`);
      assert.strictEqual(
        (await rejection(db.exec(`update public.bookmarks set user_id = '${ACCOUNT}'`))).code,
        '42501',
      );
    });
  });

  it('keeps the private schema out of reach', async () => {
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      assert.strictEqual((await rejection(db.exec('select * from private.merge_tokens'))).code, '42501');
    });
  });
});

describe('phase 2 surface', () => {
  const guest = { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } } as const;
  const userRpcs = [
    'select * from public.explore_popular()',
    'select * from public.explore_random()',
    'select * from public.explore_topics()',
    `select * from public.topic_feeds('${FEED_A}')`,
    `select * from public.search_feeds('example')`,
    `select * from public.search_topics('space')`,
    `select * from public.get_feed('${FEED_A}')`,
    `select * from public.get_feed_items('${FEED_A}')`,
    'select * from public.get_tags()',
    `select public.ensure_tag('a0000000-0000-0000-0000-00000000000a', 'News')`,
    `select public.ensure_collection('ca000000-0000-0000-0000-00000000000a', 'Recipes')`,
  ];

  for (const sql of userRpcs) {
    it(`keeps ${sql} away from anon and open to a guest`, async () => {
      await as(db, { role: 'anon' }, async () => {
        assert.strictEqual((await rejection(db.exec(sql))).code, '42501');
      });
      await as(db, guest, async () => {
        await db.exec(sql);
      });
    });
  }

  for (const table of ['public.profiles', 'public.tags', 'public.collections', 'public.feed_tags']) {
    it(`closes ${table} to anon`, async () => {
      await as(db, { role: 'anon' }, async () => {
        assert.strictEqual((await rejection(db.exec(`select * from ${table}`))).code, '42501');
      });
    });
  }

  for (const table of ['public.topics', 'public.feed_topics']) {
    it(`closes ${table} to anon and authenticated`, async () => {
      await as(db, { role: 'anon' }, async () => {
        assert.strictEqual((await rejection(db.exec(`select * from ${table}`))).code, '42501');
      });
      await as(db, guest, async () => {
        assert.strictEqual((await rejection(db.exec(`select * from ${table}`))).code, '42501');
      });
    });
  }

  it('never lets a guest write a profile or read the private views', async () => {
    await as(db, guest, async () => {
      assert.strictEqual(
        (await rejection(db.exec(`insert into public.profiles (preferred_name) values ('Someone')`))).code,
        '42501',
      );
      assert.strictEqual((await rejection(db.exec('select * from private.explore_feeds'))).code, '42501');
      assert.strictEqual((await rejection(db.exec('select * from private.feed_reviews'))).code, '42501');
    });
  });
});

describe('default-deny surface', () => {
  it('blocks anon and authenticated from the entire private schema', async () => {
    const schema = await db.query<{ anon: boolean; auth: boolean }>(`
      select
        has_schema_privilege('anon', 'private', 'USAGE') as anon,
        has_schema_privilege('authenticated', 'private', 'USAGE') as auth
    `);
    assert.deepStrictEqual(schema.rows[0], { anon: false, auth: false });

    const rels = await db.query<{ relname: string }>(`
      select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'private'
        and c.relkind in ('r', 'p', 'v', 'm')
        and (
          has_any_column_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE')
          or has_table_privilege('anon', c.oid, 'DELETE, TRUNCATE')
          or has_any_column_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE')
          or has_table_privilege('authenticated', c.oid, 'DELETE, TRUNCATE')
        )
      order by c.relname
    `);
    assert.deepStrictEqual(rels.rows, []);

    const funcs = await db.query<{ proname: string }>(`
      select p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private'
        and (
          has_function_privilege('anon', p.oid, 'EXECUTE')
          or has_function_privilege('authenticated', p.oid, 'EXECUTE')
        )
      order by p.proname
    `);
    assert.deepStrictEqual(funcs.rows, []);
  });

  it('restricts public tables and views to the explicit allowlist and requires RLS on user tables', async () => {
    const result = await db.query<{
      name: string;
      relkind: string;
      rls: boolean;
      security_invoker: boolean;
      policies: number;
      anon_read: boolean;
      anon_write: boolean;
      auth_read: boolean;
      auth_write: boolean;
    }>(`
      select
        c.relname as name,
        c.relkind::text as relkind,
        c.relrowsecurity as rls,
        coalesce('security_invoker=true' = any(c.reloptions), false) as security_invoker,
        (select count(*)::int from pg_policies pol where pol.schemaname = 'public' and pol.tablename = c.relname) as policies,
        has_any_column_privilege('anon', c.oid, 'SELECT') as anon_read,
        (has_any_column_privilege('anon', c.oid, 'INSERT, UPDATE') or has_table_privilege('anon', c.oid, 'DELETE, TRUNCATE')) as anon_write,
        has_any_column_privilege('authenticated', c.oid, 'SELECT') as auth_read,
        (has_any_column_privilege('authenticated', c.oid, 'INSERT, UPDATE') or has_table_privilege('authenticated', c.oid, 'DELETE, TRUNCATE')) as auth_write
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind in ('r', 'p', 'v', 'm')
      order by c.relname
    `);

    const tables = result.rows.filter((r) => r.relkind === 'r' || r.relkind === 'p');
    const views = result.rows.filter((r) => r.relkind === 'v' || r.relkind === 'm');

    assert.deepStrictEqual(
      tables.filter((r) => r.anon_read).map((r) => r.name),
      ['feeds', 'items'],
    );
    assert.deepStrictEqual(
      tables.filter((r) => r.anon_write).map((r) => r.name),
      [],
    );
    assert.deepStrictEqual(
      tables.filter((r) => r.auth_read).map((r) => r.name),
      [
        'bookmarks',
        'collections',
        'feed_tags',
        'feeds',
        'follows',
        'items',
        'likes',
        'playback_state',
        'preferences',
        'profiles',
        'reading_state',
        'tags',
      ],
    );
    assert.deepStrictEqual(
      tables.filter((r) => r.auth_write).map((r) => r.name),
      [
        'bookmarks',
        'collections',
        'feed_tags',
        'follows',
        'likes',
        'playback_state',
        'preferences',
        'profiles',
        'reading_state',
        'tags',
      ],
    );

    const catalogTables = new Set(['feeds', 'items']);
    const missingRls = tables
      .filter((r) => (r.auth_read || r.auth_write) && !catalogTables.has(r.name))
      .filter((r) => !r.rls || r.policies === 0)
      .map((r) => r.name);
    assert.deepStrictEqual(missingRls, []);

    assert.deepStrictEqual(
      views.filter((r) => r.anon_read || r.auth_read).map((r) => r.name),
      ['feeds_public', 'item_cards'],
    );
    assert.deepStrictEqual(
      views.filter((r) => !r.security_invoker).map((r) => r.name),
      [],
    );
  });

  it('restricts public functions callable by anon or authenticated to the explicit allowlist', async () => {
    const result = await db.query<{ name: string; anon: boolean; auth: boolean }>(`
      select distinct
        p.proname as name,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      order by p.proname
    `);

    assert.deepStrictEqual(
      result.rows.filter((r) => r.anon).map((r) => r.name),
      ['get_reader', 'get_timeline'],
    );
    assert.deepStrictEqual(
      result.rows.filter((r) => r.auth).map((r) => r.name),
      [
        'create_merge_token',
        'dismiss_import_report',
        'ensure_collection',
        'ensure_tag',
        'explore_popular',
        'explore_random',
        'explore_topics',
        'get_feed',
        'get_feed_items',
        'get_follows',
        'get_import_status',
        'get_reader',
        'get_saved',
        'get_tags',
        'get_timeline',
        'import_opml',
        'inline_suggestions',
        'is_youtube_short',
        'merge_guest',
        'request_refresh',
        'search_feeds',
        'search_topics',
        'set_playback',
        'set_reading_position',
        'topic_feeds',
      ],
    );
  });

  it('grants exact updatable columns and enforces owner filters in pg_policies', async () => {
    const expectedUpdateColumns: Record<string, string[]> = {
      bookmarks: ['collection_id', 'created_at', 'item_id'],
      collections: ['color', 'icon', 'name'],
      feed_tags: [],
      likes: [],
      playback_state: ['position_s', 'updated_at'],
      tags: ['name'],
    };

    for (const [table, expected] of Object.entries(expectedUpdateColumns)) {
      const result = await db.query<{ column_name: string }>(
        `select a.attname as column_name
         from pg_attribute a
         join pg_class c on c.oid = a.attrelid
         join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public'
           and c.relname = $1
           and a.attnum > 0
           and not a.attisdropped
           and has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE')
         order by a.attname`,
        [table],
      );
      assert.deepStrictEqual(
        result.rows.map((row) => row.column_name),
        expected,
        `${table} update columns`,
      );
    }

    const userTables = [
      'bookmarks',
      'collections',
      'feed_tags',
      'follows',
      'likes',
      'playback_state',
      'preferences',
      'profiles',
      'reading_state',
      'tags',
    ];
    const policies = await db.query<{ tablename: string; qual: string | null; with_check: string | null }>(
      `select tablename, qual, with_check
       from pg_policies
       where schemaname = 'public' and tablename = any($1)
       order by tablename`,
      [userTables],
    );
    assert.deepStrictEqual(
      policies.rows.map((row) => row.tablename),
      userTables,
    );
    for (const policy of policies.rows) {
      assert.match(policy.qual ?? '', /auth\.uid\(\)/, `${policy.tablename} qual must check auth.uid()`);
      assert.match(policy.qual ?? '', /user_id/, `${policy.tablename} qual must check user_id`);
      assert.match(policy.with_check ?? '', /auth\.uid\(\)/, `${policy.tablename} with_check must check auth.uid()`);
      assert.match(policy.with_check ?? '', /user_id/, `${policy.tablename} with_check must check user_id`);
    }
  });

  it('grants only explicit safe columns on public.feeds and hides private rows', async () => {
    const expectedColumns = [
      'description',
      'description_override',
      'health',
      'id',
      'image_override',
      'image_url',
      'kind',
      'last_success_at',
      'merged_into',
      'owner_id',
      'section',
      'site_url',
      'starter',
      'title',
      'title_override',
      'url',
    ];
    for (const role of ['anon', 'authenticated'] as const) {
      const cols = await db.query<{ column_name: string }>(
        `select a.attname as column_name
         from pg_attribute a
         join pg_class c on c.oid = a.attrelid
         join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public'
           and c.relname = 'feeds'
           and a.attnum > 0
           and not a.attisdropped
           and has_column_privilege($1, c.oid, a.attnum, 'SELECT')
         order by a.attname`,
        [role],
      );
      assert.deepStrictEqual(
        cols.rows.map((row) => row.column_name),
        expectedColumns,
        `${role} feeds columns`,
      );
    }

    const privateFeed = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
    await db.exec(
      `insert into public.feeds (id, url, title, owner_id) values ('${privateFeed}', 'https://secret.test/feed?token=abc', 'Secret', '${ACCOUNT}')`,
    );
    try {
      await as(db, { role: 'anon' }, async () => {
        const res = await db.query(`select id from public.feeds where id = '${privateFeed}'`);
        assert.strictEqual(res.rows.length, 0);
      });
      await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
        const res = await db.query(`select id from public.feeds where id = '${privateFeed}'`);
        assert.strictEqual(res.rows.length, 0);
      });
      await as(db, { role: 'authenticated', claims: { sub: ACCOUNT, is_anonymous: false } }, async () => {
        const res = await db.query(`select id from public.feeds where id = '${privateFeed}'`);
        assert.strictEqual(res.rows.length, 1);
      });
    } finally {
      await db.exec(`delete from public.feeds where id = '${privateFeed}'`);
    }
  });
});
