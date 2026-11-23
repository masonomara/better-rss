import { readFileSync } from 'node:fs';
import { ingestUrl, type IngestResult } from '../packages/server/src/ingest.ts';
import { createDb } from '../packages/server/test/db/harness.ts';
import { pgliteStore } from '../packages/server/test/db/pglite-store.ts';

const urls = readFileSync('scripts/exit-urls.txt', 'utf8').split('\n').map((line) => line.trim()).filter(Boolean);
const db = await createDb();
const store = pgliteStore(db);

const describeResult = async (url: string, outcome: IngestResult) => {
  switch (outcome.result) {
    case 'found':
    case 'discovered': {
      const row = await db.query<{ title: string; url: string; total: string }>(
        'select f.title, f.url, (select count(*) from public.items i where i.feed_id = f.id) as total from public.feeds f where f.id = $1',
        [outcome.feedId],
      );
      const feed = row.rows[0];
      return `✔ ${outcome.result.padEnd(10)} ${feed?.title ?? outcome.feedId}  ${feed?.url ?? ''}\n  ${outcome.inserted} new · ${feed?.total ?? 0} total`;
    }
    case 'no_feed':
      return `✖ ${outcome.domain} doesn't publish a feed`;
    case 'error':
      return `✖ ${url}: error ${outcome.reason}`;
  }
};

const failures: string[] = [];

console.log('── first pass');
const first = new Map<string, IngestResult>();
for (const url of urls) {
  const outcome = await ingestUrl(url, { store });
  first.set(url, outcome);
  console.log(await describeResult(url, outcome));
  const expectsNoFeed = new URL(url).hostname === 'example.com';
  if (expectsNoFeed ? outcome.result !== 'no_feed' : outcome.result !== 'discovered' && outcome.result !== 'found') {
    failures.push(`first pass: ${url} -> ${outcome.result}`);
  }
}

console.log('── second pass (expect 0 new everywhere)');
for (const url of urls) {
  const outcome = await ingestUrl(url, { store });
  console.log(await describeResult(url, outcome));
  if ((outcome.result === 'found' || outcome.result === 'discovered') && outcome.inserted !== 0) {
    failures.push(`second pass: ${url} inserted ${outcome.inserted}`);
  }
  if (first.get(url)?.result !== 'no_feed' && outcome.result !== 'found') {
    failures.push(`second pass: ${url} -> ${outcome.result}, expected found`);
  }
}

console.log('── invariants');
try {
  await db.exec(readFileSync('scripts/exit-invariants.sql', 'utf8'));
} catch (error) {
  failures.push(`invariants: ${error instanceof Error ? error.message : String(error)}`);
}
const feeds = await db.query<{ label: string }>(
  `select f.title || coalesce(' · ' || f.section, '') || '  (' || (select count(*) from public.items i where i.feed_id = f.id) || ' items)' as label
   from public.feeds f order by f.title`,
);
for (const row of feeds.rows) console.log(row.label);

if (failures.length > 0) {
  console.error(`FAIL\n${failures.map((failure) => `  ${failure}`).join('\n')}`);
  process.exit(1);
}
console.log('PASS');
process.exit(0);
