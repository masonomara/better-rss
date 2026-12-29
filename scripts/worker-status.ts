import { asObject, numberOr } from '../packages/core/src/json.ts';
import { cliDb } from './client.ts';

const flag = process.argv.indexOf('--days');
const days = flag === -1 ? 1 : Number(process.argv[flag + 1]);
if (!Number.isInteger(days) || days < 1) {
  console.error('usage: pnpm worker:status [--prod] [--days n]');
  process.exit(2);
}

const db = cliDb();
const { data, error } = await db.rpc('worker_status', { p_days: days });
if (error) throw new Error(`${error.message} (${error.code})`);

const status = asObject(data);
if (!status) throw new Error('worker_status returned an unexpected payload');

const n = (field: string) => numberOr(status[field], 0);
const pct = (part: number, whole: number) => (whole === 0 ? '0.0' : ((100 * part) / whole).toFixed(1));
const fetches = n('fetched') + n('unchanged') + n('failed') + n('throttled');
const health = asObject(status.health) ?? {};

console.log(`runs        ${n('runs')} of ${n('minutes')} minutes (${pct(n('runs'), n('minutes'))}%)`);
console.log(
  `fetches     ${fetches} · ok ${pct(n('fetched') + n('unchanged'), fetches)}% · unchanged ${pct(n('unchanged'), fetches)}% · failed ${pct(n('failed'), fetches)}% · throttled ${pct(n('throttled'), fetches)}%`,
);
console.log(`slowest run ${(n('max_ms') / 1000).toFixed(1)} s (limit 150 s) · worker errors ${n('errors')}`);
console.log(`overdue     ${n('overdue')} followed feeds more than one interval late`);
console.log(`fetched     ${(n('bytes') / 1024 / 1024).toFixed(1)} MB from publishers · ${n('feeds')} feeds with followers or starters`);
console.log(`reader      ${n('extractions')} extractions · failed ${pct(n('extract_failed'), n('extractions'))}% · p95 ${n('extract_p95_ms')} ms`);
console.log(`items       ${n('items')} rows · ${(n('items_bytes') / 1024 / 1024).toFixed(1)} MB with indexes`);
console.log(`health      ${['ok', 'slow', 'failing', 'gone'].map((state) => `${state} ${numberOr(health[state], 0)}`).join(' · ')}`);
