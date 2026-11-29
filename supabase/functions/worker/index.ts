import type { Database } from '@better-rss/core/database.types.ts';
import { refreshBatch } from '@better-rss/server/batch.ts';
import { fillDurations } from '@better-rss/server/durations.ts';
import type { RefreshReport } from '@better-rss/server/refresh.ts';
import { safeFetch } from '@better-rss/server/safe-fetch.ts';
import { asDueFeeds, supabaseDurationStore, supabaseStore } from '@better-rss/server/store.ts';
import { createClient } from '@supabase/supabase-js';
import { hasSecret } from '../_shared/guard.ts';

const BATCH = 40;

export default {
  async fetch(req: Request): Promise<Response> {
    if (!hasSecret(req, 'x-worker-key', Deno.env.get('WORKER_KEY'))) return new Response('unauthorized', { status: 401 });

    const db = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const started = Date.now();

    const { data, error } = await db.rpc('claim_due_feeds', { p_limit: BATCH });
    if (error) return new Response(error.message, { status: 500 });
    const due = asDueFeeds(data);

    const { reports, errors } = await refreshBatch(due, { store: supabaseStore(db) });
    for (const failure of errors) console.error(failure.feedId, failure.message);

    const count = (kind: RefreshReport['outcome']) => reports.filter((report) => report.outcome === kind).length;
    const run = {
      claimed: due.length,
      fetched: count('fetched'),
      unchanged: count('unchanged'),
      failed: count('failed'),
      throttled: count('throttled'),
      errors: errors.length,
      ms: Date.now() - started,
      bytes: reports.reduce((sum, report) => sum + report.bytes, 0),
    };
    await db.rpc('log_worker_run', { p_run: run });

    const key = Deno.env.get('YOUTUBE_API_KEY');
    const durations = key ? await fillDurations(supabaseDurationStore(db), key, safeFetch) : null;
    if (durations?.error) console.error(durations.error);
    return Response.json({ ...run, durations: durations?.filled ?? null });
  },
};
