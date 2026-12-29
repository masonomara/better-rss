import type { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { createDb, resetData } from './harness.ts';

let db: PGlite;

before(async () => {
  db = await createDb();
});

describe('harness stubs', () => {
  it('loads pg_trgm into the extensions schema', async () => {
    await db.exec('create extension if not exists pg_trgm with schema extensions');
    const result = await db.query<{ score: number }>(`select extensions.similarity('the verge', 'verge') as score`);
    assert.ok((result.rows[0]?.score ?? 0) > 0.3);
  });

  it('gives users a created_at and cascades their sessions', async () => {
    await resetData(db);
    const user = await db.query<{ id: string; created_at: Date }>(
      `insert into auth.users (email) values ('a@test.dev') returning id, created_at`,
    );
    const id = user.rows[0]?.id;
    assert.ok(user.rows[0]?.created_at instanceof Date);
    await db.query('insert into auth.sessions (user_id, updated_at) values ($1, now())', [id]);
    await db.query('delete from auth.users where id = $1', [id]);
    const left = await db.query('select 1 from auth.sessions');
    assert.strictEqual(left.rows.length, 0);
  });
});
