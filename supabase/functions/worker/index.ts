import type { Database } from '@better-rss/core/database.types.ts';
import { cloudflareClassifier, tagBatch } from '@better-rss/server/classify.ts';
import { fillDurations } from '@better-rss/server/durations.ts';
import { runImports } from '@better-rss/server/importer.ts';
import { refreshBatch, type RefreshReport } from '@better-rss/server/refresh.ts';
import { safeFetch } from '@better-rss/server/safe-fetch.ts';
import {
  asDueFeeds,
  supabaseDurationStore,
  supabaseImportStore,
  supabaseStore,
  supabaseTaggerStore,
} from '@better-rss/server/store.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type Db = SupabaseClient<Database>;

const REFRESH_BATCH = 40;
const TAG_BATCH = 10;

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
  for (let i = 0; i < av.length; i++) diff |= av[i] ^ bv[i];
  return diff === 0;
}

function routeOf(req: Request, name: string): string {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  const segment = `/${name}`;
  if (path === segment || path.endsWith(segment)) return '/';
  const idx = path.indexOf(`${segment}/`);
  return idx === -1 ? path || '/' : path.slice(idx + segment.length);
}

async function handleRefresh(db: Db): Promise<Response> {
  const started = Date.now();
  const { data, error } = await db.rpc('claim_due_feeds', { p_limit: REFRESH_BATCH });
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
}

async function handleImporter(db: Db): Promise<Response> {
  const run = await runImports(supabaseImportStore(db), { store: supabaseStore(db) });
  return Response.json(run);
}

async function handleTagger(db: Db): Promise<Response> {
  const accountId = Deno.env.get('CLOUDFLARE_ACCOUNT_ID');
  const apiToken = Deno.env.get('CLOUDFLARE_API_TOKEN');
  if (!accountId || !apiToken) {
    return new Response('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required', { status: 500 });
  }
  const report = await tagBatch(supabaseTaggerStore(db), cloudflareClassifier(accountId, apiToken), TAG_BATCH);
  return Response.json(report);
}

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
    if (!(await hasSecret(req, 'x-worker-key', Deno.env.get('WORKER_KEY')))) {
      return new Response('unauthorized', { status: 401 });
    }

    const db = createClient<Database>(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { persistSession: false } },
    );

    switch (routeOf(req, 'worker')) {
      case '/':
      case '/refresh':
        return handleRefresh(db);
      case '/importer':
        return handleImporter(db);
      case '/tagger':
        return handleTagger(db);
      default:
        return new Response('not found', { status: 404 });
    }
  },
};
