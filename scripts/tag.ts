import { cloudflareClassifier, tagBatch, type TagReport } from '../packages/server/src/classify.ts';
import { supabaseTaggerStore } from '../packages/server/src/store.ts';
import { cliDb } from './client.ts';

const BATCH = 10;

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
if (!accountId || !apiToken) {
  console.error('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required');
  process.exit(2);
}

const db = cliDb();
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
