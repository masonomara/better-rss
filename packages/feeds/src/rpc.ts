import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';

type Functions = Database['public']['Functions'];

/**
 * Calls a Postgres function by name, typed by `database.types.ts`, and answers what PostgREST would: rows for a
 * function that returns a set, otherwise its value. Every store is built on one, so production (`supabaseRpc`)
 * and the database tests (`pgliteRpc` in supabase/test) run the same store code.
 */
export type Rpc = <F extends keyof Functions>(
  fn: F,
  ...args: Functions[F]['Args'] extends Record<PropertyKey, never>
    ? []
    : // Optional when every parameter has a default, as with `supabase.rpc`.
      Partial<Functions[F]['Args']> extends Functions[F]['Args']
      ? [args?: Functions[F]['Args']]
      : [args: Functions[F]['Args']]
) => Promise<Functions[F]['Returns']>;

export function supabaseRpc(db: SupabaseClient<Database>): Rpc {
  return async (fn, ...args) => {
    // Supabase reports failures in the result instead of throwing; turn them into a thrown Error.
    const { data, error } = await db.rpc(fn, args[0] as never);
    if (error) throw new Error(`${error.message} (${error.code})`);
    return data;
  };
}
