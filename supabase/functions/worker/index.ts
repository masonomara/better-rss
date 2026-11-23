import type { Database } from '@better-rss/core/database.types.ts';
import { mapPool } from '@better-rss/server/pool.ts';
import { deferFeed, refreshFeed, type RefreshReport } from '@better-rss/server/refresh.ts';
import { asDueFeeds, supabaseStore, type DueFeed } from '@better-rss/server/store.ts';
import { createClient } from '@supabase/supabase-js';
import { hasSecret } from '../_shared/guard.ts';

const BATCH = 40;
const HOSTS_AT_ONCE = 8;
const BUDGET_MS = 100_000;

const hostOf = (feed: DueFeed) => new URL(feed.url).hostname;

function groupByHost(feeds: DueFeed[]): DueFeed[][] {
  const groups = new Map<string, DueFeed[]>();
  for (const feed of feeds) {
    const host = hostOf(feed);
    groups.set(host, [...(groups.get(host) ?? []), feed]);
  }
  return [...groups.values()];
}

export default {
  async fetch(req: Request): Promise<Response> {
    if (!hasSecret(req, 'x-worker-key', Deno.env.get('WORKER_KEY'))) return new Response('unauthorized', { status: 401 });

    const db = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const store = supabaseStore(db);
    const started = Date.now();

    const { data, error } = await db.rpc('claim_due_feeds', { p_limit: BATCH });
    if (error) return new Response(error.message, { status: 500 });
    const due = asDueFeeds(data);

    const reports: RefreshReport[] = [];
    let errors = 0;
    await mapPool(groupByHost(due), HOSTS_AT_ONCE, async (feeds) => {
      let paused: boolean = false;
      for (const feed of feeds) {
        if (Date.now() - started > BUDGET_MS) return;
        try {
          const report: RefreshReport = paused ? await deferFeed(feed, { store }) : await refreshFeed(feed, { store });
          reports.push(report);
          paused ||= report.outcome === 'throttled';
        } catch (failure) {
          errors++;
          console.error(feed.id, failure instanceof Error ? failure.message : String(failure));
        }
      }
    });

    const count = (kind: RefreshReport['outcome']) => reports.filter((report) => report.outcome === kind).length;
    const run = {
      claimed: due.length,
      fetched: count('fetched'),
      unchanged: count('unchanged'),
      failed: count('failed'),
      throttled: count('throttled'),
      errors,
      ms: Date.now() - started,
    };
    await db.rpc('log_worker_run', { p_run: run });
    return Response.json(run);
  },
};
