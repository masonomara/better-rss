import { durationStore, fillDurations } from '@better-rss/feeds/durations.ts';
import { feedStore } from '@better-rss/feeds/feed-store.ts';
import { importStore, runImports } from '@better-rss/feeds/importer.ts';
import { type RefreshReport, refreshBatch } from '@better-rss/feeds/refresh.ts';
import { supabaseRpc } from '@better-rss/feeds/rpc.ts';
import { assignTopics, cloudflareClassifier, topicStore } from '@better-rss/feeds/topics.ts';
import { routeOf, type ServiceClient, serviceClient } from '../_shared/service.ts';

const REFRESH_BATCH = 40;
const TOPIC_BATCH = 10;

async function hasSecret(req: Request, header: string, secret: string | undefined): Promise<boolean> {
  const given = req.headers.get(header);
  if (!secret || !given) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(secret)),
  ]);
  const av = new Uint8Array(a);
  const bv = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < av.length; i++) diff |= av[i]! ^ bv[i]!;
  return diff === 0;
}

async function handleRefresh(db: ServiceClient): Promise<Response> {
  const started = Date.now();
  const { claimed, reports, errors } = await refreshBatch({ store: feedStore(supabaseRpc(db)), limit: REFRESH_BATCH });
  for (const failure of errors) console.error(failure.feedId, failure.message);

  const count = (kind: RefreshReport['outcome']) => reports.filter((report) => report.outcome === kind).length;
  const run = {
    claimed,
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
  const durations = key ? await fillDurations({ store: durationStore(supabaseRpc(db)), key }) : null;
  if (durations?.error) console.error(durations.error);
  return Response.json({ ...run, durations: durations?.filled ?? null });
}

async function handleImporter(db: ServiceClient): Promise<Response> {
  return Response.json(
    await runImports({ store: importStore(supabaseRpc(db)), ingest: { store: feedStore(supabaseRpc(db)) } }),
  );
}

async function handleTopics(db: ServiceClient): Promise<Response> {
  // Local stacks without Cloudflare keys set TOPICS=off (pnpm dev writes it), so the cron job stays quiet there.
  // Production never sets it, so missing keys there still fail loudly below.
  if (Deno.env.get('TOPICS') === 'off') return Response.json({ skipped: 'TOPICS=off' });
  const accountId = Deno.env.get('CLOUDFLARE_ACCOUNT_ID');
  const apiToken = Deno.env.get('CLOUDFLARE_API_TOKEN');
  if (!accountId || !apiToken) {
    return new Response('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required', { status: 500 });
  }
  const classify = cloudflareClassifier(accountId, apiToken);
  return Response.json(await assignTopics({ store: topicStore(supabaseRpc(db)), classify, limit: TOPIC_BATCH }));
}

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
    if (!(await hasSecret(req, 'x-worker-key', Deno.env.get('WORKER_KEY')))) {
      return new Response('unauthorized', { status: 401 });
    }

    const db = serviceClient();
    const route = routeOf(req, 'worker');

    // A job that throws (e.g. a failed claim RPC) answers 500 with its message, so the cron caller sees the cause
    // and not the runtime's generic error. The caller already proved it holds WORKER_KEY.
    try {
      switch (route) {
        case '/':
        case '/refresh':
          return await handleRefresh(db);
        case '/importer':
          return await handleImporter(db);
        case '/topics':
        // The cron job still calls /tagger; it moves to /topics with the migration that renames record_tagging and
        // claim_untagged_feeds, and this alias goes then.
        case '/tagger':
          return await handleTopics(db);
        default:
          return new Response('not found', { status: 404 });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(route, message);
      return new Response(message, { status: 500 });
    }
  },
};
