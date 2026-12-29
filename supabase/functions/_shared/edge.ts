import type { Database } from '@better-rss/server/database.types.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type ServiceClient = SupabaseClient<Database>;

export function serviceClient(): ServiceClient {
  return createClient<Database>(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { persistSession: false } },
  );
}

export function routeOf(req: Request, name: string): string {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  const segment = `/${name}`;
  if (path.endsWith(segment)) return '/';
  const idx = path.indexOf(`${segment}/`);
  return idx === -1 ? path || '/' : path.slice(idx + segment.length);
}
