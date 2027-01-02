// `pnpm db:ship`: checks production against the migrations, then says exactly what to run next. It only reads
// production (`supabase db query --remote --read-only`, `supabase db push --remote --dry-run`). Every step that changes
// production is printed for you to run, never run here.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createDbFrom, migrations } from '../test/migrate.ts';
import { formatSchema, type Sections, schemaQuery } from '../test/schema-dump.ts';
import {
  allowKnownDrift,
  type CronJob,
  changedFunctions,
  KNOWN_DRIFT,
  linesOnlyIn,
  nextSteps,
  rpcNames,
  splitMigrations,
  staleCronJobs,
} from './ship-plan.ts';

const ROOT = new URL('../../', import.meta.url);

// 1. Which migrations production has applied, and which are still to push.
const applied = remote<{ versions: string[] }>(
  'select array(select version from supabase_migrations.schema_migrations order by version) as versions',
)[0]?.versions;
if (!applied) fail('Could not read production’s migration history.');
const { unknown, shipped, pending } = splitMigrations(applied, migrations());
if (unknown.length > 0) {
  fail(`Production has migrations this branch doesn't: ${unknown.join(', ')}. Pull them before shipping.`);
}

// 2. Production's schema against what its migrations should have built.
section(`Production has applied ${shipped.length} migrations, all in supabase/migrations.`);
const expectedDb = await createDbFrom(shipped);
const expected = formatSchema((await expectedDb.query<Sections>(schemaQuery())).rows[0]!);
await expectedDb.close();
const { schema: actual, present } = allowKnownDrift(
  formatSchema(remote<Sections>(schemaQuery())[0]!),
  expected,
  KNOWN_DRIFT,
);
KNOWN_DRIFT.forEach((drift, i) => {
  console.log(`  known drift ${present[i] ? '(present)' : '(gone: delete it from KNOWN_DRIFT)'}: ${drift.why}`);
});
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

// The schema check can't see what pg_cron actually runs: compare each job's latest run with its definition. Only
// runs since the scheduler started count, so a daily job's run from before a restart isn't blamed on the new one.
const stale = staleCronJobs(
  remote<CronJob>(
    `select j.jobname, j.command, (select d.command from cron.job_run_details d where d.jobid = j.jobid
       and d.start_time >= coalesce((select min(backend_start) from pg_stat_activity
         where application_name = 'pg_cron scheduler'), '-infinity')
       order by d.start_time desc limit 1) as last_run from cron.job j order by j.jobname`,
  ),
);
if (stale.length > 0) {
  console.log(`! pg_cron last ran something other than the definition of ${stale.join(', ')}.`);
  console.log(
    '  Its scheduler works from a stale copy of cron.job: restart the database from the dashboard, then rerun.',
  );
} else {
  console.log('✔ Every cron job last ran its current definition.');
}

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
  const plan = nextSteps({
    changed: await changedFunctions(shipped, migrations()),
    serverCalls: callers('supabase/functions', 'packages/feeds/src'),
    appCalls: callers('apps/mobile/src'),
    deploy,
    push,
  });
  console.log(plan.steps.map((step, i) => `  ${i + 1}. ${step}`).join('\n'));
  console.log('  3. pnpm db:ship   (production should then match, with nothing to push)');
  console.log(plan.reason);
  if (plan.app.length > 0) {
    console.log(`! The app calls ${plan.app.join(', ')}. App versions already installed must keep working after this.`);
  }
}
console.log('These change production: run them yourself. An agent adds --yes only after you approve that step.');

/** The SQL functions called as `rpc('name'` anywhere in these folders' non-test TypeScript. */
function callers(...dirs: string[]): Set<string> {
  const names = new Set<string>();
  for (const dir of dirs) {
    for (const file of readdirSync(new URL(`${dir}/`, ROOT), { recursive: true, encoding: 'utf8' })) {
      if (!/\.tsx?$/.test(file) || file.includes('.test.')) continue;
      for (const name of rpcNames(readFileSync(new URL(`${dir}/${file}`, ROOT), 'utf8'))) names.add(name);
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
