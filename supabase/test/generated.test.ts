import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { it } from 'node:test';
import { createDb } from './harness.ts';
import { dumpSchema, firstDifference } from './schema-dump.ts';
import { databaseFacts, typeFacts } from './types-drift.ts';

// Both files are generated from the migrations, so a migration change without a rerun fails here.
const db = await createDb();
const SCHEMA_FILE = new URL('../schema.sql', import.meta.url);

it('supabase/schema.sql matches the migrations', async () => {
  const schema = await dumpSchema(db);
  // `pnpm db:schema` runs this file with WRITE_SCHEMA set.
  if (process.env.WRITE_SCHEMA) return writeFileSync(SCHEMA_FILE, schema);

  const saved = existsSync(SCHEMA_FILE) ? readFileSync(SCHEMA_FILE, 'utf8') : '';
  assert.ok(
    saved === schema,
    [
      'supabase/schema.sql is stale: run `pnpm db:schema` and commit it.',
      firstDifference(saved, schema, ['file', 'migrations']),
    ].join('\n'),
  );
});

it('packages/feeds/src/database.types.ts matches the migrations', async () => {
  const types = typeFacts();
  const database = await databaseFacts(db);
  const missing = [...database].filter((fact) => !types.has(fact)).sort();
  const extra = [...types].filter((fact) => !database.has(fact)).sort();
  assert.ok(
    missing.length + extra.length === 0,
    [
      'packages/feeds/src/database.types.ts is stale: with `supabase start` running, run `pnpm db:types` and commit it.',
      ...missing.map((fact) => `  database has: ${fact}`),
      ...extra.map((fact) => `  types have:   ${fact}`),
    ].join('\n'),
  );
});
