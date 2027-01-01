import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDb, resetData, SERVICE, userId } from './harness.ts';

let db: PGlite;

before(async () => {
  db = await createDb();
});

beforeEach(async () => {
  await resetData(db);
});

describe('store_apple_refresh_token', () => {
  it('replaces the stored secret for a user', async () => {
    await as(db, SERVICE, async () => {
      await db.query(`select public.store_apple_refresh_token($1, 'one')`, [userId(1)]);
      await db.query(`select public.store_apple_refresh_token($1, 'two')`, [userId(1)]);
    });
    const rows = await db.query<{ secret: string }>('select secret from vault.secrets');
    assert.deepStrictEqual(rows.rows, [{ secret: 'two' }]);
  });

  it('reads the stored secret back, or null', async () => {
    await as(db, SERVICE, async () => {
      await db.query(`select public.store_apple_refresh_token($1, 'one')`, [userId(1)]);
      const hit = await db.query<{ t: string | null }>(`select public.read_apple_refresh_token($1) as t`, [userId(1)]);
      const miss = await db.query<{ t: string | null }>(`select public.read_apple_refresh_token($1) as t`, [userId(2)]);
      assert.strictEqual(hit.rows[0]?.t, 'one');
      assert.strictEqual(miss.rows[0]?.t, null);
    });
  });
});

describe('delete_apple_refresh_token', () => {
  it('removes only that user’s secret', async () => {
    await db.exec(
      `insert into vault.secrets (name, secret) values ('apple_refresh:${userId(1)}', 'a'), ('apple_refresh:${userId(2)}', 'b')`,
    );
    await as(db, SERVICE, () => db.query('select public.delete_apple_refresh_token($1)', [userId(1)]));
    const left = await db.query<{ name: string }>('select name from vault.secrets');
    assert.deepStrictEqual(left.rows, [{ name: `apple_refresh:${userId(2)}` }]);
  });
});
