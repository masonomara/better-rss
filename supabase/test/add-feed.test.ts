import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createDb, resetData, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const USER = userId(1);

const db = await createDb();
const rpc = pgliteRpc(db);

beforeEach(async () => {
  await resetData(db);
});

const allow = (who: string, ip: string | null) => rpc('allow_discover', { p_user_id: who, p_ip: ip });

describe('allow_discover', () => {
  it('allows 30 an hour per user and refuses the 31st', async () => {
    for (let i = 0; i < 30; i++) assert.strictEqual(await allow(USER, null), true);
    assert.strictEqual(await allow(USER, null), false);
    assert.strictEqual(await allow(userId(2), null), true);
  });

  it('allows 120 an hour per IP across users and refuses the 121st', async () => {
    for (let i = 0; i < 120; i++) assert.strictEqual(await allow(userId(i + 1), '203.0.113.7'), true);
    assert.strictEqual(await allow(userId(999), '203.0.113.7'), false);
    assert.strictEqual(await allow(userId(999), '203.0.113.8'), true);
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
    await rpc('note_requested_domain', { p_domain: 'Example.COM' });
    await rpc('note_requested_domain', { p_domain: 'example.com' });
    const rows = await db.query<{ domain: string; requests: number }>(
      'select domain, requests from public.requested_domains',
    );
    assert.deepStrictEqual(rows.rows, [{ domain: 'example.com', requests: 2 }]);
  });
});
