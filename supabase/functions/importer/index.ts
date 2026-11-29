import type { Database } from '@better-rss/core/database.types.ts';
import { runImports } from '@better-rss/server/importer.ts';
import { supabaseImportStore, supabaseStore } from '@better-rss/server/store.ts';
import { createClient } from '@supabase/supabase-js';
import { hasSecret } from '../_shared/guard.ts';

export default {
  async fetch(req: Request): Promise<Response> {
    if (!hasSecret(req, 'x-worker-key', Deno.env.get('WORKER_KEY'))) return new Response('unauthorized', { status: 401 });
    const db = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const run = await runImports(supabaseImportStore(db), { store: supabaseStore(db) });
    return Response.json(run);
  },
};
