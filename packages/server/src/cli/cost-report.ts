import { parseArgs } from 'node:util';
import type { Database } from '@better-rss/core/database.types.ts';
import { asObject, numberOr } from '@better-rss/core/json.ts';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  process.exit(2);
}

const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '14' },
    plan: { type: 'string', default: '25' },
    compute: { type: 'string', default: '0' },
    'egress-gb': { type: 'string', default: '0' },
    'egress-gb-price': { type: 'string', default: '0.09' },
    'invocation-million-price': { type: 'string', default: '2' },
    neurons: { type: 'string', default: '0' },
    'neuron-thousand-price': { type: 'string', default: '0.011' },
    other: { type: 'string', default: '0' },
  },
});

type Option = keyof typeof values;

function number(name: Option): number {
  const value = Number(values[name]);
  if (!Number.isFinite(value) || value < 0) {
    console.error(`--${name} must be a non-negative number`);
    process.exit(2);
  }
  return value;
}

const days = number('days');
if (!Number.isInteger(days) || days < 1) {
  console.error('--days must be a whole number of days');
  process.exit(2);
}

const db = createClient<Database>(url, key, { auth: { persistSession: false } });
const { data, error } = await db.rpc('worker_status', { p_days: days });
if (error) throw new Error(`${error.message} (${error.code})`);
const status = asObject(data);
if (!status) throw new Error('worker_status returned an unexpected payload');
const n = (field: string) => numberOr(status[field], 0);

const FREE_NEURONS_PER_MONTH = 10_000 * 30;
const perMonth = 30 / days;
const feeds = n('feeds');
const fetches = n('fetched') + n('unchanged') + n('failed') + n('throttled');
const invocationsPerMonth = (n('runs') + n('extractions')) * perMonth;
const fetchedGbPerMonth = (n('bytes') / 1024 ** 3) * perMonth;
const neuronsOver = Math.max(0, number('neurons') - FREE_NEURONS_PER_MONTH);

const lines: [string, number][] = [
  ['plan', number('plan')],
  ['compute', number('compute')],
  ['egress (invoice GB × price)', number('egress-gb') * number('egress-gb-price')],
  ['function invocations', (invocationsPerMonth / 1e6) * number('invocation-million-price')],
  ['Workers AI over the free allocation', (neuronsOver / 1000) * number('neuron-thousand-price')],
  ['other', number('other')],
];
const monthly = lines.reduce((sum, [, amount]) => sum + amount, 0);

console.log(`window          ${days} days, scaled to 30`);
console.log(`feeds           ${feeds} with followers or starters`);
console.log(`fetches/day     ${Math.round(fetches / days)}`);
console.log(`fetched/month   ${fetchedGbPerMonth.toFixed(2)} GB from publishers (inbound, not billed as egress)`);
console.log(`invocations/mo  ${Math.round(invocationsPerMonth)} (worker runs + reader extractions)`);
for (const [label, amount] of lines) console.log(`  ${label.padEnd(36)} $${amount.toFixed(2)}`);
console.log(`monthly         $${monthly.toFixed(2)}`);
console.log(`per 1,000 feeds $${feeds === 0 ? '0.00' : ((monthly * 1000) / feeds).toFixed(2)} / month`);
