import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createDb, resetData, userId } from './harness.ts';
import { pgliteRpc } from './pglite-rpc.ts';

const db = await createDb();
const rpc = pgliteRpc(db);

beforeEach(async () => {
  await resetData(db);
});

describe('store_apple_refresh_token', () => {
  it('replaces the stored secret for a user', async () => {
    await rpc('store_apple_refresh_token', { p_user_id: userId(1), p_token: 'one' });
    await rpc('store_apple_refresh_token', { p_user_id: userId(1), p_token: 'two' });
    const rows = await db.query<{ secret: string }>('select secret from vault.secrets');
    assert.deepStrictEqual(rows.rows, [{ secret: 'two' }]);
  });

  it('reads the stored secret back, or null', async () => {
    await rpc('store_apple_refresh_token', { p_user_id: userId(1), p_token: 'one' });
    assert.strictEqual(await rpc('read_apple_refresh_token', { p_user_id: userId(1) }), 'one');
    assert.strictEqual(await rpc('read_apple_refresh_token', { p_user_id: userId(2) }), null);
  });
});

describe('delete_apple_refresh_token', () => {
  it('removes only that user’s secret', async () => {
    await db.exec(
      `insert into vault.secrets (name, secret) values ('apple_refresh:${userId(1)}', 'a'), ('apple_refresh:${userId(2)}', 'b')`,
    );
    await rpc('delete_apple_refresh_token', { p_user_id: userId(1) });
    const left = await db.query<{ name: string }>('select name from vault.secrets');
    assert.deepStrictEqual(left.rows, [{ name: `apple_refresh:${userId(2)}` }]);
  });
});
