import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDb, resetData, SERVICE } from './harness.ts';

const USER = '11111111-1111-1111-1111-111111111111';
const user = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

let db: PGlite;

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
});

const allow = async (who: string, ip: string | null) => {
  const result = await as(db, SERVICE, () =>
    db.query<{ ok: boolean }>('select public.allow_discover($1, $2) as ok', [who, ip]),
  );
  return result.rows[0]?.ok;
};

describe('allow_discover', () => {
  it('allows 30 an hour per user and refuses the 31st', async () => {
    for (let i = 0; i < 30; i++) assert.strictEqual(await allow(USER, null), true);
    assert.strictEqual(await allow(USER, null), false);
    assert.strictEqual(await allow(user(2), null), true);
  });

  it('allows 120 an hour per IP across users and refuses the 121st', async () => {
    for (let i = 0; i < 120; i++) assert.strictEqual(await allow(user(i + 1), '203.0.113.7'), true);
    assert.strictEqual(await allow(user(999), '203.0.113.7'), false);
    assert.strictEqual(await allow(user(999), '203.0.113.8'), true);
  });

  it('forgets requests older than an hour, and prunes rows older than a day', async () => {
    for (let i = 0; i < 30; i++) await allow(USER, null);
    await db.exec(`update private.discover_log set at = now() - interval '2 hours'`);
    assert.strictEqual(await allow(USER, null), true);
    await db.exec(`update private.discover_log set at = now() - interval '2 days'`);
    await allow(USER, null);
    const rows = await db.query<{ n: number }>('select count(*)::int as n from private.discover_log');
    assert.strictEqual(rows.rows[0]?.n, 1);
  });
});

describe('note_requested_domain', () => {
  it('counts a domain request and lowercases it', async () => {
    await as(db, SERVICE, async () => {
      await db.query(`select public.note_requested_domain('Example.COM')`);
      await db.query(`select public.note_requested_domain('example.com')`);
    });
    const rows = await db.query<{ domain: string; requests: number }>(
      'select domain, requests from public.requested_domains',
    );
    assert.deepStrictEqual(rows.rows, [{ domain: 'example.com', requests: 2 }]);
  });
});
