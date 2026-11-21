import type { Database, Json } from '@better-rss/core/database.types.ts';
import { ingestUrl } from '@better-rss/server/ingest.ts';
import { asObject, numberOr } from '@better-rss/server/json.ts';
import { mapPool } from '@better-rss/server/pool.ts';
import { supabaseStore } from '@better-rss/server/store.ts';
import { createClient } from '@supabase/supabase-js';
import { hasSpikeKey } from '../_shared/guard.ts';

const urlOf = (message: Json): string | null => {
  const url = asObject(message)?.url;
  return typeof url === 'string' ? url : null;
};

export default {
  async fetch(req: Request): Promise<Response> {
    if (!hasSpikeKey(req, Deno.env.get('SPIKE_KEY'))) return new Response('unauthorized', { status: 401 });
    const body: Json = await req.json().catch(() => null);
    const options = asObject(body);
    const n = numberOr(options?.n, 10);
    const concurrency = numberOr(options?.concurrency, 4);

    const db = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const store = supabaseStore(db);
    const started = performance.now();

    const claimed = await db.rpc('claim_fetch_jobs', { p_n: n });
    if (claimed.error) return Response.json({ error: claimed.error.message }, { status: 500 });

    const results = await mapPool(claimed.data, concurrency, async (job) => {
      const url = urlOf(job.message);
      if (!url) return { url: null, result: 'invalid_job' };
      const outcome = await ingestUrl(url, { store });
      if (outcome.result === 'error') return { url, result: outcome.result, reason: outcome.reason };
      await db.rpc('complete_fetch_job', { p_msg_id: job.msg_id });
      return { url, result: outcome.result, ...('timings' in outcome ? outcome.timings : {}) };
    });
    return Response.json({ wallMs: Math.round(performance.now() - started), results });
  },
};
