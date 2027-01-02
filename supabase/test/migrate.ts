import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

// Building a database from the migrations, with no test-runner hooks, so scripts can use it too. Tests go through
// harness.ts, which adds the snapshot cache and closes each database when the file is done.

const MIGRATIONS = new URL('../migrations/', import.meta.url);

/** What Supabase provides before the migrations run: roles, and fakes of auth, vault, cron and net. */
export const PRELUDE = `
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

grant usage on schema public to postgres, anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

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

/** A database with only these migrations applied, built fresh and not cached. The caller closes it. */
export async function createDbFrom(chosen: { sql: string }[]): Promise<PGlite> {
  const db = new PGlite({ extensions: { pg_trgm } });
  for (const sql of [PRELUDE, ...chosen.map((migration) => migration.sql)]) await db.exec(sql);
  return db;
}
