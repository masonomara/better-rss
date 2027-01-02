// `pnpm db:ship`: checks production against the migrations, then says exactly what to run next. It only reads
// production (`supabase db query --remote --read-only`, `supabase db push --remote --dry-run`). Every step that changes
// production is printed for you to run, never run here.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createDbFrom, migrations } from '../test/migrate.ts';
import { formatSchema, type Sections, schemaQuery } from '../test/schema-dump.ts';
import { databaseFacts } from '../test/types-drift.ts';

/**
 * Differences production is known to have from its migrations, each harmless and explained. The schema line(s)
 * production shows, and what the migrations give instead.
 */
const KNOWN_DRIFT = [
  {
    why: 'items_id_seq: production grants less than the baselines (no anon or authenticated), since before Phase 4',
    production: ['grant select, usage on sequence public.items_id_seq to service_role;'],
    migrations: [
      'grant select, update, usage on sequence public.items_id_seq to anon;',
      'grant select, update, usage on sequence public.items_id_seq to authenticated;',
      'grant select, update, usage on sequence public.items_id_seq to service_role;',
    ],
  },
];

const ROOT = new URL('../../', import.meta.url);
const version = (name: string) => name.split('_')[0] ?? name;

// 1. Which migrations production has applied, and which are still to push.
const applied = remote<{ versions: string[] }>(
  'select array(select version from supabase_migrations.schema_migrations order by version) as versions',
)[0]?.versions;
if (!applied) fail('Could not read production’s migration history.');
const local = migrations();
const unknown = applied.filter((v) => !local.some((m) => version(m.name) === v));
if (unknown.length > 0) {
  fail(`Production has migrations this branch doesn't: ${unknown.join(', ')}. Pull them before shipping.`);
}
const shipped = local.filter((m) => applied.includes(version(m.name)));
const pending = local.filter((m) => !applied.includes(version(m.name)));

// 2. Production's schema against what its migrations should have built.
section(`Production has applied ${shipped.length} migrations, all in supabase/migrations.`);
const expectedDb = await createDbFrom(shipped);
const expected = formatSchema((await expectedDb.query<Sections>(schemaQuery())).rows[0]!);
await expectedDb.close();
let actual = formatSchema(remote<Sections>(schemaQuery())[0]!);
for (const drift of KNOWN_DRIFT) {
  const seen = actual.includes(drift.production.join('\n'));
  if (seen) actual = actual.replace(drift.production.join('\n'), drift.migrations.join('\n'));
  console.log(`  known drift ${seen ? '(present)' : '(gone: delete it from KNOWN_DRIFT)'}: ${drift.why}`);
}
if (actual !== expected) {
  const differences = [
    ...linesOnlyIn(actual, expected).map((line) => `  production only: ${line}`),
    ...linesOnlyIn(expected, actual).map((line) => `  migrations only: ${line}`),
  ];
  console.log(`✘ Production's schema differs from its migrations:\n${differences.slice(0, 40).join('\n')}`);
  if (differences.length > 40) console.log(`  … and ${differences.length - 40} more lines`);
  fail('Find out why before pushing anything: someone changed production by hand, or a migration was edited.');
}
console.log('✔ Production matches its migrations.');

// 3. What a push would apply, as the CLI reports it.
section(
  pending.length === 0 ? 'No migrations to push.' : `Migrations to push: ${pending.map((m) => m.name).join(', ')}`,
);
// `db push` targets the local stack unless told `--remote`, in this CLI; `functions deploy` is always remote.
const push = 'supabase db push --remote';
const dryRun = spawnSync('supabase', ['db', 'push', '--remote', '--dry-run'], { cwd: ROOT, encoding: 'utf8' });
console.log(indent(`${dryRun.stdout}${dryRun.stderr}`.replace(/^.*new version.*\n|^.*recommend.*\n/gim, '')));
if (dryRun.status !== 0) fail(`${push} --dry-run failed; see above.`);

// 4. What to run, in order.
const functions = readdirSync(new URL('supabase/functions/', ROOT), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
  .map((entry) => entry.name);
const deploy = `supabase functions deploy ${functions.join(' ')}`;
const uncommitted = spawnSync(
  'git',
  ['status', '--porcelain', '--', 'supabase/migrations', 'supabase/functions', 'packages/feeds/src'],
  { cwd: ROOT, encoding: 'utf8' },
).stdout.trim();

section('Next');
if (uncommitted) console.log(`! Uncommitted changes to what ships; commit them first:\n${indent(uncommitted)}`);
if (pending.length === 0) {
  console.log(`Nothing to push. If supabase/functions or packages/feeds changed since the last deploy:\n  ${deploy}`);
} else {
  // Production equals its migrations (step 2), so the functions a push adds or changes show up locally.
  const changed = await changedFunctions(shipped, local);
  const server = changed.filter((fn) => callers('supabase/functions', 'packages/feeds/src').has(fn));
  const app = changed.filter((fn) => callers('apps/mobile/src').has(fn));
  const steps = server.length > 0 ? [push, deploy] : [deploy, push];
  console.log(steps.map((step, i) => `  ${i + 1}. ${step}`).join('\n'));
  console.log('  3. pnpm db:ship   (production should then match, with nothing to push)');
  console.log(
    server.length > 0
      ? `Push first: the migrations change ${server.join(', ')}, which the new server code calls.`
      : // The usual case: the new worker sends fields the old database ignores. Pushing first would let the old
        // worker keep writing rows the migration's backfill has already passed.
        'Functions first: no pending migration changes a SQL function the server code calls.',
  );
  if (app.length > 0) {
    console.log(`! The app calls ${app.join(', ')}. App versions already installed must keep working after this.`);
  }
}
console.log('These change production: run them yourself. An agent adds --yes only after you approve that step.');

/** Public functions whose name or arguments differ after `to` from after `from`. */
async function changedFunctions(from: { sql: string }[], to: { sql: string }[]): Promise<string[]> {
  const signatures = async (chosen: { sql: string }[]) => {
    const db = await createDbFrom(chosen);
    const facts = [...(await databaseFacts(db))].filter((fact) => fact.startsWith('function '));
    await db.close();
    return new Set(facts);
  };
  const [before, after] = await Promise.all([signatures(from), signatures(to)]);
  const names = [...after].filter((fact) => !before.has(fact)).map((fact) => fact.slice(9, fact.indexOf('(')));
  return [...new Set(names)].sort();
}

/** The SQL functions called as `rpc('name'` anywhere in these folders' non-test TypeScript. */
function callers(...dirs: string[]): Set<string> {
  const names = new Set<string>();
  for (const dir of dirs) {
    for (const file of readdirSync(new URL(`${dir}/`, ROOT), { recursive: true, encoding: 'utf8' })) {
      if (!/\.tsx?$/.test(file) || file.includes('.test.')) continue;
      const text = readFileSync(new URL(`${dir}/${file}`, ROOT), 'utf8');
      for (const match of text.matchAll(/\brpc\(\s*'([a-z_]+)'/g)) names.add(match[1]!);
    }
  }
  return names;
}

function remote<T>(sql: string): T[] {
  const run = spawnSync('supabase', ['db', 'query', '--remote', '--read-only', '--output-format', 'json', sql], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  // The rows are data from the database, only ever parsed here, never acted on.
  const out = JSON.parse(run.stdout || '{}') as { rows?: T[]; error?: { message: string } };
  if (run.status !== 0 || !out.rows) fail(`supabase db query --remote failed: ${out.error?.message ?? run.stderr}`);
  return out.rows;
}

function linesOnlyIn(a: string, b: string): string[] {
  const counts = new Map<string, number>();
  for (const line of b.split('\n')) counts.set(line, (counts.get(line) ?? 0) + 1);
  return a.split('\n').filter((line) => {
    const left = counts.get(line) ?? 0;
    counts.set(line, left - 1);
    return left <= 0 && line.trim() !== '';
  });
}

function section(title: string) {
  console.log(`\n${title}`);
}

function indent(text: string) {
  return text
    .trimEnd()
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');
}

function fail(message: string): never {
  console.error(`\n✘ ${message}`);
  process.exit(1);
}
