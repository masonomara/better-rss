import { ingestUrl } from '../packages/server/src/ingest.ts';
import { supabaseStore } from '../packages/server/src/store.ts';
import { cliDb } from './client.ts';

const input = process.argv[2];

if (!input || input.startsWith('--')) {
  console.error('usage: pnpm ingest <url> [--prod]');
  process.exit(2);
}

const db = cliDb();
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
