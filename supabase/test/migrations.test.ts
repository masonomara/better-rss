import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createDb } from './harness.ts';
import { migrations } from './migrate.ts';
import { dumpSchema, firstDifference } from './schema-dump.ts';

// Conventions for supabase/migrations (kept here, since the CLI warns about any non-migration file in that folder):
// - Production is migrated forward. Never edit a migration that has shipped; add a new one.
// - Every migration after the baselines must be safe to run twice: `create or replace`, `if not exists`,
//   `drop ... if exists` before a re-create, `on conflict` for data. This test runs them twice.
// - Changing a function's signature means drop and create, which loses its grants, so restate them in the same
//   migration. supabase/schema.sql shows the grants that result.

/** The first five files are the baselines production started from. They build from nothing and never run twice. */
const BASELINES = 5;

it('every migration after the baselines can run again without changing the schema', async () => {
  const db = await createDb();
  const before = await dumpSchema(db);
  for (const { name, sql } of migrations().slice(BASELINES)) {
    await db.exec(sql).catch((error: Error) => {
      throw new Error(`${name} fails on a second run: ${error.message}`);
    });
  }
  const after = await dumpSchema(db);
  assert.ok(
    after === before,
    ['Running the migrations again changed the schema.', firstDifference(before, after, ['once', 'twice'])].join('\n'),
  );
});
