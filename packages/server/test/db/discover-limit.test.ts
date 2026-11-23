import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { as, createDb, resetData } from './harness.ts';

const USER = '11111111-1111-1111-1111-111111111111';
const user = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

let db: PGlite;

beforeAll(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
});

const allow = async (who: string, ip: string | null) => {
  const result = await as(db, { role: 'service_role' }, () =>
    db.query<{ ok: boolean }>('select public.allow_discover($1, $2) as ok', [who, ip]),
  );
  return result.rows[0]?.ok;
};

describe('allow_discover', () => {
  it('allows 30 an hour per user and refuses the 31st', async () => {
    for (let i = 0; i < 30; i++) expect(await allow(USER, null)).toBe(true);
    expect(await allow(USER, null)).toBe(false);
    expect(await allow(user(2), null)).toBe(true);
  });

  it('allows 120 an hour per IP across users and refuses the 121st', async () => {
    for (let i = 0; i < 120; i++) expect(await allow(user(i + 1), '203.0.113.7')).toBe(true);
    expect(await allow(user(999), '203.0.113.7')).toBe(false);
    expect(await allow(user(999), '203.0.113.8')).toBe(true);
  });

  it('forgets requests older than an hour, and prunes rows older than a day', async () => {
    for (let i = 0; i < 30; i++) await allow(USER, null);
    await db.exec(`update private.discover_log set at = now() - interval '2 hours'`);
    expect(await allow(USER, null)).toBe(true);
    await db.exec(`update private.discover_log set at = now() - interval '2 days'`);
    await allow(USER, null);
    const rows = await db.query<{ n: number }>('select count(*)::int as n from private.discover_log');
    expect(rows.rows[0]?.n).toBe(1);
  });

  it('counts a domain request and lowercases it', async () => {
    await as(db, { role: 'service_role' }, async () => {
      await db.query(`select public.note_requested_domain('Example.COM')`);
      await db.query(`select public.note_requested_domain('example.com')`);
    });
    const rows = await db.query<{ domain: string; requests: number }>('select domain, requests from public.requested_domains');
    expect(rows.rows).toEqual([{ domain: 'example.com', requests: 2 }]);
  });
});
