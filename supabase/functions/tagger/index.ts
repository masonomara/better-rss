import type { Database } from '@better-rss/core/database.types.ts';
import { cloudflareClassifier } from '@better-rss/server/classify.ts';
import { supabaseTaggerStore } from '@better-rss/server/store.ts';
import { tagBatch } from '@better-rss/server/tagger.ts';
import { createClient } from '@supabase/supabase-js';
import { hasSecret } from '../_shared/guard.ts';

const BATCH = 10;

export default {
  async fetch(req: Request): Promise<Response> {
    if (!hasSecret(req, 'x-worker-key', Deno.env.get('WORKER_KEY'))) return new Response('unauthorized', { status: 401 });
    const accountId = Deno.env.get('CLOUDFLARE_ACCOUNT_ID');
    const apiToken = Deno.env.get('CLOUDFLARE_API_TOKEN');
    if (!accountId || !apiToken) return new Response('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required', { status: 500 });

    const db = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const report = await tagBatch(supabaseTaggerStore(db), cloudflareClassifier(accountId, apiToken), BATCH);
    return Response.json(report);
  },
};
