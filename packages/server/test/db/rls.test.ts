import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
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

beforeAll(async () => {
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
      expect(await count('public.feeds')).toBe(2);
      expect(await count('public.items')).toBe(1);
    });
  });

  it.each(['anon', 'authenticated'] as const)('stops %s writing the catalog', async (role) => {
    const actor = role === 'anon' ? ({ role } as const) : ({ role, claims: { sub: GUEST, is_anonymous: true } } as const);
    await as(db, actor, async () => {
      const insertFeed = await rejection(db.exec(`insert into public.feeds (url, title) values ('https://x.test', 'x')`));
      expect(insertFeed.code).toBe('42501');
      const updateFeed = await rejection(db.exec(`update public.feeds set title = 'hacked'`));
      expect(updateFeed.code).toBe('42501');
      const deleteItems = await rejection(db.exec(`delete from public.items`));
      expect(deleteItems.code).toBe('42501');
    });
  });

  it('hides feed_aliases from anon and authenticated', async () => {
    await as(db, { role: 'anon' }, async () => {
      expect((await rejection(db.exec('select * from public.feed_aliases'))).code).toBe('42501');
    });
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      expect((await rejection(db.exec('select * from public.feed_aliases'))).code).toBe('42501');
    });
  });
});

describe('library isolation', () => {
  it('shows a guest only their own follows', async () => {
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      expect(await count('public.follows')).toBe(1);
    });
  });

  it('rejects writes on behalf of another user', async () => {
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      const result = await rejection(
        db.exec(`insert into public.follows (user_id, feed_id) values ('${ACCOUNT}', '${FEED_A}')`),
      );
      expect(result.message).toMatch(/row-level security/);
    });
  });

  it('defaults user_id to the caller', async () => {
    await as(db, { role: 'authenticated', claims: { sub: ACCOUNT, is_anonymous: false } }, async () => {
      await db.exec(`insert into public.follows (feed_id) values ('${FEED_A}')`);
      expect(await count('public.follows')).toBe(2);
      await db.exec(`delete from public.follows where feed_id = '${FEED_A}'`);
    });
  });

  it('gives anon no access to follows', async () => {
    await as(db, { role: 'anon' }, async () => {
      expect((await rejection(db.exec('select * from public.follows'))).code).toBe('42501');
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
    `select public.worker_status(1)`,
    `select public.ingest_feed('{}'::jsonb, '[]'::jsonb)`,
    `select public.store_apple_refresh_token('${GUEST}', 't')`,
    `select public.read_apple_refresh_token('${GUEST}')`,
  ];

  it.each(calls)('is service-role only: %s', async (sql) => {
    await as(db, { role: 'anon' }, async () => {
      expect((await rejection(db.exec(sql))).code).toBe('42501');
    });
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      expect((await rejection(db.exec(sql))).code).toBe('42501');
    });
  });

  it('keeps guest RPCs away from anon', async () => {
    await as(db, { role: 'anon' }, async () => {
      expect((await rejection(db.exec('select public.create_merge_token()'))).code).toBe('42501');
      expect((await rejection(db.exec(`select public.merge_guest('${GUEST}')`))).code).toBe('42501');
    });
  });

  it.each([`select * from public.get_saved('bookmarks')`, 'select * from public.get_follows()', 'select public.request_refresh()'])(
    'keeps %s away from anon',
    async (sql) => {
      await as(db, { role: 'anon' }, async () => {
        expect((await rejection(db.exec(sql))).code).toBe('42501');
      });
    },
  );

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
      expect((await rejection(db.exec('select * from public.requested_domains'))).code).toBe('42501');
    });
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      expect((await rejection(db.exec('select * from public.requested_domains'))).code).toBe('42501');
    });
  });

  it('keeps saves closed to anon and forbids editing them', async () => {
    await as(db, { role: 'anon' }, async () => {
      expect((await rejection(db.exec('select * from public.bookmarks'))).code).toBe('42501');
    });
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      expect((await rejection(db.exec(`update public.bookmarks set created_at = now()`))).code).toBe('42501');
    });
  });

  it('keeps the private schema out of reach', async () => {
    await as(db, { role: 'authenticated', claims: { sub: GUEST, is_anonymous: true } }, async () => {
      expect((await rejection(db.exec('select * from private.merge_tokens'))).code).toBe('42501');
    });
  });
});
