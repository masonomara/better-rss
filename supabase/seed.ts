import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { parseOpml } from 'feedsmith';
import type { Database } from '../packages/feeds/src/database.types.ts';
import { feedStore } from '../packages/feeds/src/feed-store.ts';
import { ingestUrl } from '../packages/feeds/src/ingest.ts';
import { supabaseRpc } from '../packages/feeds/src/rpc.ts';
import { mapPool } from '../packages/feeds/src/util.ts';

const MAX_OPML_FEEDS = 1000;

type Outline = NonNullable<NonNullable<ReturnType<typeof parseOpml>['body']>['outlines']>[number];

function readOpml(xml: string): { url: string; group: string | null }[] {
  const out: { url: string; group: string | null }[] = [];
  const walk = (outlines: Outline[] | undefined, group: string | null) => {
    for (const outline of outlines ?? []) {
      if (out.length >= MAX_OPML_FEEDS) return;
      if (outline.xmlUrl) {
        const url = outline.xmlUrl.trim();
        if (/^https?:\/\//i.test(url)) out.push({ url, group });
      } else {
        walk(outline.outlines, outline.title ?? outline.text ?? group);
      }
    }
  };
  walk(parseOpml(xml).body?.outlines, null);
  return out;
}

const TITLE_OVERRIDES: Record<string, string> = {
  'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml': 'The New York Times',
  'https://www.newyorker.com/feed/everything': 'The New Yorker',
  'https://feeds.npr.org/1001/rss.xml': 'NPR News',
  'https://xkcd.com/atom.xml': 'xkcd',
};

const file = process.argv[2];
const explore = process.argv.includes('--explore');

if (!file || file.startsWith('--')) {
  console.error('usage: pnpm catalog:seed <file.opml> [--explore]');
  process.exit(2);
}

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');
  process.exit(2);
}

const feeds = readOpml(readFileSync(file, 'utf8'));
const db = createClient<Database>(url, key, { auth: { persistSession: false } });
const store = feedStore(supabaseRpc(db));

const results = await mapPool(feeds, 4, async (entry) => ({ entry, outcome: await ingestUrl(entry.url, { store }) }));

let failed = 0;
for (const { entry, outcome } of results) {
  if (outcome.result === 'found' || outcome.result === 'discovered') {
    const titleOverride = TITLE_OVERRIDES[entry.url];
    const changes = {
      ...(entry.group?.toLowerCase() === 'starter' ? { starter: true } : {}),
      ...(explore ? { explore_override: true } : {}),
      ...(titleOverride ? { title_override: titleOverride } : {}),
    };
    if (Object.keys(changes).length > 0) {
      const { error } = await db.from('feeds').update(changes).eq('id', outcome.feedId);
      if (error) throw new Error(error.message);
    }
    console.log(`✔ ${entry.url}`);
  } else {
    failed++;
    console.log(`✘ ${entry.url}  ${outcome.result === 'error' ? (outcome.detail ?? outcome.reason) : outcome.result}`);
  }
}
console.log(`${results.length - failed} of ${results.length} seeded`);
