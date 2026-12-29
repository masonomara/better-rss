import type { Database } from '@better-rss/core/database.types.ts';
import { createClient } from '@supabase/supabase-js';
import { ingestUrl } from '../ingest.ts';
import { supabaseStore } from '../store.ts';

const input = process.argv[2];
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!input) {
  console.error('usage: pnpm ingest <url>');
  process.exit(2);
}
if (!url || !key) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (copy .env.example to .env)');
  process.exit(2);
}

const db = createClient<Database>(url, key, { auth: { persistSession: false } });
const outcome = await ingestUrl(input, { store: supabaseStore(db) });

switch (outcome.result) {
  case 'found':
  case 'discovered': {
    const { data: feed } = await db.from('feeds_public').select('title, url').eq('id', outcome.feedId).single();
    const { count } = await db.from('items').select('*', { count: 'exact', head: true }).eq('feed_id', outcome.feedId);
    console.log(`✔ ${outcome.result.padEnd(10)} ${feed?.title ?? outcome.feedId}  ${feed?.url ?? ''}`);
    console.log(`  ${outcome.inserted} new · ${count ?? 0} total`);
    break;
  }
  case 'no_feed':
    console.log(`✖ ${outcome.domain} doesn't publish a feed`);
    process.exitCode = 1;
    break;
  case 'error':
    console.log(`✖ error: ${outcome.reason}`);
    process.exitCode = 1;
}
