import { readFileSync } from 'node:fs';
import type { Database } from '@better-rss/core/database.types.ts';
import { readOpml } from '@better-rss/core/opml.ts';
import { createClient } from '@supabase/supabase-js';
import { ingestUrl } from '../ingest.ts';
import { mapPool } from '../pool.ts';
import { supabaseStore } from '../store.ts';

const file = process.argv[2];
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const explore = process.argv.includes('--explore');

if (!file || file.startsWith('--')) {
  console.error('usage: pnpm catalog:seed <file.opml> [--explore]');
  process.exit(2);
}
if (!url || !key) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  process.exit(2);
}

const feeds = readOpml(readFileSync(file, 'utf8'));
const db = createClient<Database>(url, key, { auth: { persistSession: false } });
const store = supabaseStore(db);

const results = await mapPool(feeds, 4, async (entry) => ({ entry, outcome: await ingestUrl(entry.url, { store }) }));

let failed = 0;
for (const { entry, outcome } of results) {
  if (outcome.result === 'found' || outcome.result === 'discovered') {
    const changes = { ...(entry.group?.toLowerCase() === 'starter' ? { starter: true } : {}), ...(explore ? { explore_override: true } : {}) };
    if (Object.keys(changes).length > 0) {
      const { error } = await db.from('feeds').update(changes).eq('id', outcome.feedId);
      if (error) throw new Error(error.message);
    }
    console.log(`✔ ${entry.url}`);
  } else {
    failed++;
    console.log(`✘ ${entry.url}  ${outcome.result === 'error' ? outcome.reason : outcome.result}`);
  }
}
console.log(`${results.length - failed} of ${results.length} seeded`);
