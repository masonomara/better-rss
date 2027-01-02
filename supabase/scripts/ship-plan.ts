// The decisions behind `pnpm db:ship`, kept apart from its I/O so supabase/test/ship-plan.test.ts can check them.
import { createDbFrom } from '../test/migrate.ts';
import { databaseFacts } from '../test/types-drift.ts';

export type Drift = { why: string; production: string[]; migrations: string[] };

/**
 * Differences production is known to have from the migrations it has applied, each harmless and explained: the
 * schema line(s) production shows, and what those migrations give instead. Fix one with a new migration that makes
 * the migrations match production, keep the entry until that migration is pushed, then delete it (db:ship says when).
 */
export const KNOWN_DRIFT: Drift[] = [];

const version = (name: string) => name.split('_')[0] ?? name;

/** Splits the local migrations by whether production has applied them, and finds versions only production has. */
export function splitMigrations<M extends { name: string }>(applied: string[], local: M[]) {
  return {
    unknown: applied.filter((v) => !local.some((m) => version(m.name) === v)),
    shipped: local.filter((m) => applied.includes(version(m.name))),
    pending: local.filter((m) => !applied.includes(version(m.name))),
  };
}

/**
 * Production's schema with each known drift swapped for what the migrations give, and which drifts were there. A drift
 * is there only while production shows its form and the migrations still give theirs: once a fix migration has
 * shipped, both show production's form, nothing is swapped, and the entry can go.
 */
export function allowKnownDrift(
  production: string,
  expected: string,
  drifts: Drift[],
): { schema: string; present: boolean[] } {
  let schema = production;
  const present = drifts.map((drift) => {
    const seen = schema.includes(drift.production.join('\n')) && expected.includes(drift.migrations.join('\n'));
    if (seen) schema = schema.replace(drift.production.join('\n'), drift.migrations.join('\n'));
    return seen;
  });
  return { schema, present };
}

export type CronJob = { jobname: string; command: string; last_run: string | null };

/**
 * The cron jobs whose latest run executed something other than their definition. pg_cron's scheduler keeps its own
 * copy of cron.job; once that copy is stale, jobs run old commands, cron changes in migrations never take effect, and
 * only a database restart reloads it. Jobs that have not run since the scheduler started are skipped.
 */
export function staleCronJobs(jobs: CronJob[]): string[] {
  return jobs.filter((job) => job.last_run !== null && job.last_run !== job.command).map((job) => job.jobname);
}

/** Non-blank lines of `a` that `b` lacks, counting repeats, so a line `b` has once answers for one line of `a`. */
export function linesOnlyIn(a: string, b: string): string[] {
  const counts = new Map<string, number>();
  for (const line of b.split('\n')) counts.set(line, (counts.get(line) ?? 0) + 1);
  return a.split('\n').filter((line) => {
    const left = counts.get(line) ?? 0;
    counts.set(line, left - 1);
    return left <= 0 && line.trim() !== '';
  });
}

/** The SQL functions a source file calls as `rpc('name'`. */
export function rpcNames(source: string): string[] {
  return [...source.matchAll(/\brpc\(\s*'([a-z_]+)'/g)].map((match) => match[1]!);
}

/**
 * The order to ship pending migrations and functions in. Functions first is the usual case: the new worker sends
 * fields the old database ignores, and pushing first would let the old worker keep writing rows the migration's
 * backfill has already passed. But if a pending migration changes an SQL function the new server code calls, that
 * code fails until the push, so the push goes first.
 */
export function nextSteps(plan: {
  changed: string[];
  serverCalls: Set<string>;
  appCalls: Set<string>;
  deploy: string;
  push: string;
}) {
  const server = plan.changed.filter((fn) => plan.serverCalls.has(fn));
  return {
    steps: server.length > 0 ? [plan.push, plan.deploy] : [plan.deploy, plan.push],
    reason:
      server.length > 0
        ? `Push first: the migrations change ${server.join(', ')}, which the new server code calls.`
        : 'Functions first: no pending migration changes a SQL function the server code calls.',
    app: plan.changed.filter((fn) => plan.appCalls.has(fn)),
  };
}

/** Public functions whose name or arguments differ after migrations `to` from after `from`. */
export async function changedFunctions(from: { sql: string }[], to: { sql: string }[]): Promise<string[]> {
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
