import type { Database } from '@better-rss/server/database.types.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type ServiceClient = SupabaseClient<Database>;

export function serviceClient(): ServiceClient {
  return createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  });
}

/** The path after the function's name, e.g. `/refresh` for `/functions/v1/worker/refresh`, or `/` for none. */
export function routeOf(req: Request, fn: string): string {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  if (path.endsWith(`/${fn}`)) return '/';
  const idx = path.indexOf(`/${fn}/`);
  return idx === -1 ? path || '/' : path.slice(idx + fn.length + 1);
}
