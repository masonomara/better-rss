import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { after } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import type { Database } from '../../packages/feeds/src/database.types.ts';

const MIGRATIONS = new URL('../migrations/', import.meta.url);

const PRELUDE = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  is_anonymous boolean not null default false,
  created_at timestamptz not null default now()
);
create table auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  refreshed_at timestamp
);
create function auth.jwt() returns jsonb language sql stable as
  $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select (auth.jwt() ->> 'sub')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;

create schema extensions;

create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text not null);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(secret text, name text default null, description text default '')
returns uuid language sql as
  $$ insert into vault.secrets (name, secret) values (name, secret) returning id $$;

create schema cron;
create table cron.job (jobname text primary key, schedule text not null, command text not null);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
  $$ insert into cron.job values (job_name, schedule, command)
     on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command; select 1::bigint $$;
create function cron.schedule_in_database(job_name text, schedule text, command text, database text, username text default null, active boolean default true)
returns bigint language sql as $$ select 1::bigint $$;
create schema net;
create function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', timeout_milliseconds int default 1000)
returns bigint language sql as $$ select 1::bigint $$;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

type Claims = { sub: string; is_anonymous: boolean };
export type Actor = { role: 'anon' } | { role: 'authenticated'; claims: Claims } | { role: 'service_role' };

export const SERVICE: Actor = { role: 'service_role' };

/** A signed-in user; a guest unless `anonymous` is false. */
export const signedIn = (sub: string, anonymous = true): Actor => ({
  role: 'authenticated',
  claims: { sub, is_anonymous: anonymous },
});

/** Fixed, ordered ids: `userId(n)` and `feedId(n)` differ only in their fourth group. */
export const userId = (n: number) => `00000000-0000-0000-0001-${String(n).padStart(12, '0')}`;
export const feedId = (n: number) => `00000000-0000-0000-0002-${String(n).padStart(12, '0')}`;

// An open PGlite keeps Node alive for ~10 s after the last test, so close every database once the file is done.
const open: PGlite[] = [];
after(() => Promise.all(open.filter((db) => !db.closed).map((db) => db.close())));

export async function createDb(): Promise<PGlite> {
  const scripts = schemaScripts();
  const name = `${fingerprint(scripts)}.tgz`;
  const snapshot = new URL(name, SNAPSHOTS);
  // Read it whole now: a lazy `openAsBlob` fails if another test file renames a fresh snapshot over it meanwhile.
  const saved = existsSync(snapshot) ? new Blob([readFileSync(snapshot)]) : null;
  const db = new PGlite({ extensions: { pg_trgm }, ...(saved && { loadDataDir: saved }) });
  open.push(db);
  if (saved) return db;
  for (const sql of scripts) await db.exec(sql);
  await saveSnapshot(db, name);
  return db;
}

function schemaScripts(): string[] {
  return [PRELUDE, ...migrations().map((migration) => migration.sql)];
}

/** Every migration in order, minus the `create extension` lines for pg_cron and pg_net, which the prelude fakes. */
export function migrations(): { name: string; sql: string }[] {
  const files = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  return files.map((name) => ({
    name,
    sql: readFileSync(new URL(name, MIGRATIONS), 'utf8').replace(
      /create extension (if not exists )?"?(pg_cron|pg_net)"?[^;]*;/gi,
      '',
    ),
  }));
}

// Migrating takes 0.75 s and loading a saved copy 0.25 s, so the first file to build a schema saves it, named by
// a hash of everything that shapes it. Editing a migration or upgrading PGlite changes the name.
const SNAPSHOTS = new URL('../../node_modules/.cache/test-db/', import.meta.url);

function fingerprint(scripts: string[]): string {
  const pglite = readFileSync(new URL('../package.json', import.meta.resolve('@electric-sql/pglite')));
  const hash = createHash('sha256').update(pglite);
  for (const sql of scripts) hash.update('\0').update(sql);
  return hash.digest('hex').slice(0, 16);
}

async function saveSnapshot(db: PGlite, name: string): Promise<void> {
  const dump = new Uint8Array(await (await db.dumpDataDir('gzip')).arrayBuffer());
  mkdirSync(SNAPSHOTS, { recursive: true });
  // Test files run in parallel, so write under a private name and rename, which is atomic.
  const temp = new URL(`${process.pid}.tmp`, SNAPSHOTS);
  writeFileSync(temp, dump);
  renameSync(temp, new URL(name, SNAPSHOTS));
  for (const old of readdirSync(SNAPSHOTS)) {
    if (old.endsWith('.tgz') && old !== name) rmSync(new URL(old, SNAPSHOTS), { force: true });
  }
}

/** Runs the SQL a migration scheduled under this name. */
export async function runCronJob(db: PGlite, name: string): Promise<void> {
  const job = await db.query<{ command: string }>('select command from cron.job where jobname = $1', [name]);
  const command = job.rows[0]?.command;
  if (!command) throw new Error(`no cron job named ${name}`);
  await db.exec(command);
}

export async function resetData(db: PGlite): Promise<void> {
  await db.exec(`
    truncate public.feeds, public.feed_aliases, public.items, public.follows, public.bookmarks,
      public.likes, public.requested_domains, public.topics, public.feed_topics, public.tags,
      public.feed_tags, public.collections, public.profiles, private.feed_reviews,
      private.merge_tokens, private.refresh_requests, private.discover_log, private.worker_runs,
      public.reading_state, public.playback_state, public.preferences, private.site_rules, private.extractions,
      private.article_log, private.import_queue,
      vault.secrets restart identity cascade;
    delete from auth.users;
  `);
}

export async function as<T>(db: PGlite, actor: Actor, run: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${actor.role}`);
  const claims = actor.role === 'authenticated' ? JSON.stringify({ role: 'authenticated', ...actor.claims }) : '';
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  try {
    return await run();
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

type PublicTables = Database['public']['Tables'];
type Insert<T extends keyof PublicTables> = PublicTables[T]['Insert'];

/**
 * Inserts test rows, typed by `database.types.ts` so a renamed column fails typecheck. Runs as whichever role is
 * current, the owner outside `as()`, so RLS doesn't apply. `feed`, `item` and `user` fill the columns a test
 * rarely cares about and return the new id.
 */
export function maker(db: PGlite) {
  const insert = async (table: string, rows: Record<string, unknown>[], returning = 'null'): Promise<unknown[]> => {
    const cols = [...new Set(rows.flatMap((row) => Object.keys(row).filter((key) => row[key] !== undefined)))];
    const params: unknown[] = [];
    const values = rows.map(
      (row) =>
        `(${cols.map((col) => (col in row && row[col] !== undefined ? `$${params.push(row[col])}` : 'default')).join(', ')})`,
    );
    const sql = `insert into ${table} (${cols.join(', ')}) values ${values.join(', ')} returning ${returning} as v`;
    return (await db.query<{ v: unknown }>(sql, params)).rows.map((row) => row.v);
  };

  return {
    /** Any rows into any public table. */
    row: async <T extends keyof PublicTables>(table: T, ...rows: Insert<T>[]): Promise<void> => {
      await insert(`public.${table}`, rows);
    },

    feed: async (feed: Partial<Insert<'feeds'>> = {}): Promise<string> => {
      const id = feed.id ?? randomUUID();
      await insert('public.feeds', [{ url: `https://${id}.test/feed`, title: 'Feed', ...feed, id }]);
      return id;
    },

    /** An item, seen and sorted now unless given either time. */
    item: async (item: Pick<Insert<'items'>, 'feed_id'> & Partial<Insert<'items'>>): Promise<number> => {
      const at = item.sort_at ?? item.first_seen_at ?? new Date().toISOString();
      const [id] = await insert(
        'public.items',
        [{ item_key: randomUUID(), first_seen_at: at, sort_at: at, ...item }],
        'id',
      );
      return id as number;
    },

    /** A guest unless given an email or `is_anonymous: false`. */
    user: async (user: { id?: string; email?: string; is_anonymous?: boolean; created_at?: string } = {}) => {
      const id = user.id ?? randomUUID();
      await insert('auth.users', [{ is_anonymous: user.email === undefined, ...user, id }]);
      return id;
    },

    follow: async (userId: string, ...feedIds: string[]): Promise<void> => {
      await insert(
        'public.follows',
        feedIds.map((feed_id) => ({ user_id: userId, feed_id })),
      );
    },
  };
}

/** How many rows a query returns, as whichever role is current. */
export async function countRows(db: PGlite, sql: string, params?: unknown[]): Promise<number> {
  return (await db.query(sql, params)).rows.length;
}

export async function rejection(promise: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) return { code: (error as Error & { code?: string }).code, message: error.message };
    throw error;
  }
  throw new Error('expected the statement to be rejected');
}
