import { readFileSync } from 'node:fs';
import { readOpml } from '../packages/core/src/opml.ts';
import { ingestUrl } from '../packages/server/src/ingest.ts';
import { mapPool } from '../packages/server/src/pool.ts';
import { supabaseStore } from '../packages/server/src/store.ts';
import { cliDb } from './client.ts';

const file = process.argv[2];
const explore = process.argv.includes('--explore');

if (!file || file.startsWith('--')) {
  console.error('usage: pnpm catalog:seed <file.opml> [--explore] [--prod]');
  process.exit(2);
}

const feeds = readOpml(readFileSync(file, 'utf8'));
const db = cliDb();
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
