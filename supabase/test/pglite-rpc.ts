import type { PGlite } from '@electric-sql/pglite';
import type { Database } from '../../packages/feeds/src/database.types.ts';
import type { Rpc } from '../../packages/feeds/src/rpc.ts';
import { type Actor, as, SERVICE } from './harness.ts';

/** The arguments `fn` takes, e.g. to pass a varying set of them through a test helper. */
export type RpcArgs<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Args'];

type Signature = { returnsSet: boolean; returnsVoid: boolean; jsonArgs: Set<string> };

// Read each function's signature once per database, however many `Rpc`s are made on it.
const signatures = new WeakMap<PGlite, Map<string, Promise<Signature>>>();

/**
 * An `Rpc` on PGlite that answers as PostgREST does, so stores built on it run unchanged. Arguments go by name, JSON
 * arguments as JSON text, and results come back through `to_jsonb`, the same conversion PostgREST relies on, so
 * bigints arrive as numbers and timestamps as strings. Calls run as `actor`: the service role by default, as the
 * Edge Functions do, or `signedIn(...)` / `{ role: 'anon' }` to call as the app would.
 */
export function pgliteRpc(db: PGlite, actor: Actor = SERVICE): Rpc {
  if (!signatures.has(db)) signatures.set(db, new Map());
  const cache = signatures.get(db)!;
  const signature = (fn: string) => {
    if (!cache.has(fn)) cache.set(fn, readSignature(db, fn));
    return cache.get(fn)!;
  };

  return (async (fn: string, args: Record<string, unknown> = {}) => {
    const { returnsSet, returnsVoid, jsonArgs } = await signature(fn);
    // Like PostgREST, an argument left undefined is left out, so the function's default applies.
    const given = Object.entries(args).filter(([, value]) => value !== undefined);
    const call = `public.${fn}(${given.map(([name], i) => `${name} => $${i + 1}`).join(', ')})`;
    const params = given.map(([name, value]) => (jsonArgs.has(name) ? JSON.stringify(value) : value));
    const sql = returnsSet
      ? `select to_jsonb(r) as v from ${call} r`
      : returnsVoid
        ? `select ${call}, null as v`
        : `select to_jsonb(${call}) as v`;
    const { rows } = await as(db, actor, () => db.query<{ v: unknown }>(sql, params));
    return returnsSet ? rows.map((row) => row.v) : (rows[0]?.v ?? null);
  }) as Rpc;
}

async function readSignature(db: PGlite, fn: string): Promise<Signature> {
  const { rows } = await db.query<{ returns_set: boolean; returns: string; names: string[] | null; types: string[] }>(
    `select proretset as returns_set, prorettype::regtype::text as returns, proargnames as names,
            proargtypes::regtype[]::text[] as types
       from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`,
    [fn],
  );
  const [proc, ...overloads] = rows;
  if (!proc || overloads.length > 0) throw new Error(`expected one public.${fn}, found ${rows.length}`);
  const jsonArgs = new Set((proc.names ?? []).filter((_, i) => /^jsonb?$/.test(proc.types[i] ?? '')));
  return { returnsSet: proc.returns_set, returnsVoid: proc.returns === 'void', jsonArgs };
}
