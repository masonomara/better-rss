import type { Database } from '@better-rss/core/database.types.ts';
import { createClient } from '@supabase/supabase-js';
import { cloudflareClassifier } from '../classify.ts';
import { supabaseTaggerStore } from '../store.ts';
import { tagBatch, type TagReport } from '../tagger.ts';

const BATCH = 10;

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
if (!url || !key || !accountId || !apiToken) {
  console.error('SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required');
  process.exit(2);
}

const db = createClient<Database>(url, key, { auth: { persistSession: false } });
const store = supabaseTaggerStore(db);
const classify = cloudflareClassifier(accountId, apiToken);

const total: TagReport = { claimed: 0, tagged: 0, flagged: 0, failed: 0 };
for (;;) {
  const report = await tagBatch(store, classify, BATCH);
  if (report.claimed === 0) break;
  console.log(`claimed ${report.claimed} · tagged ${report.tagged} · flagged ${report.flagged} · failed ${report.failed}`);
  total.claimed += report.claimed;
  total.tagged += report.tagged;
  total.flagged += report.flagged;
  total.failed += report.failed;
}
console.log(`done: ${total.tagged} tagged, ${total.flagged} flagged, ${total.failed} failed (a failed feed is retried after 15 minutes)`);
