import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const MIGRATIONS = new URL('../../../../supabase/migrations/', import.meta.url);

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

create schema pgmq;
create type pgmq.message_record as (msg_id bigint, read_ct int, enqueued_at timestamptz, vt timestamptz, message jsonb);
create table pgmq.messages (
  msg_id bigserial primary key,
  queue text not null,
  read_ct int not null default 0,
  enqueued_at timestamptz not null default now(),
  vt timestamptz not null default now(),
  message jsonb not null
);
create function pgmq.create(queue_name text) returns void language sql as $$ select $$;
create function pgmq.drop_queue(queue_name text) returns boolean language sql as $$ select true $$;

create schema cron;
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$ select 1::bigint $$;
create function cron.schedule_in_database(job_name text, schedule text, command text, database text, username text default null, active boolean default true)
returns bigint language sql as $$ select 1::bigint $$;
create schema net;
create function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}', timeout_milliseconds int default 1000)
returns bigint language sql as $$ select 1::bigint $$;
create function pgmq.send(queue_name text, msg jsonb) returns bigint language sql as
  $$ insert into pgmq.messages (queue, message) values (queue_name, msg) returning msg_id $$;
create function pgmq.read(queue_name text, vt int, qty int) returns setof pgmq.message_record language sql as $$
  update pgmq.messages m set vt = now() + make_interval(secs => read.vt), read_ct = read_ct + 1
  where m.msg_id in (
    select msg_id from pgmq.messages where queue = queue_name and pgmq.messages.vt <= now()
    order by msg_id limit qty for update skip locked)
  returning m.msg_id, m.read_ct, m.enqueued_at, m.vt, m.message
$$;
create function pgmq.delete(queue_name text, msg_id bigint) returns boolean language sql as
  $$ with d as (delete from pgmq.messages where queue = queue_name and pgmq.messages.msg_id = delete.msg_id returning 1)
     select exists (select 1 from d) $$;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export type Claims = { sub: string; is_anonymous: boolean };
export type Actor = { role: 'anon' } | { role: 'authenticated'; claims: Claims } | { role: 'service_role' };

export async function createDb(before?: string): Promise<PGlite> {
  const db = new PGlite({ extensions: { pg_trgm } });
  await db.exec(PRELUDE);
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql') && (before === undefined || name < before)).sort();
  for (const file of files) {
    const sql = readFileSync(new URL(file, MIGRATIONS), 'utf8').replace(
      /create extension (if not exists )?"?(pgmq|pg_cron|pg_net)"?[^;]*;/gi,
      '',
    );
    await db.exec(sql);
  }
  return db;
}

export async function resetData(db: PGlite): Promise<void> {
  await db.exec(`
    truncate public.feeds, public.feed_aliases, public.items, public.follows, public.bookmarks,
      public.likes, public.requested_domains, public.topics, public.feed_topics, public.tags,
      public.feed_tags, public.collections, public.profiles, private.feed_reviews,
      private.merge_tokens, private.refresh_requests, private.discover_log, private.worker_runs,
      public.reading_state, public.preferences, private.site_rules, private.extractions,
      private.article_log, private.import_queue,
      vault.secrets, pgmq.messages restart identity cascade;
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

export async function rejection(promise: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) return { code: (error as Error & { code?: string }).code, message: error.message };
    throw error;
  }
  throw new Error('expected the statement to be rejected');
}
