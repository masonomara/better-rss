import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { decodeBody } from '../packages/core/src/encoding.ts';
import { normalizeFeed } from '../packages/core/src/normalize.ts';
import { NotAFeedError, parseFeedBody } from '../packages/core/src/parse.ts';
import { needsExtraction } from '../packages/core/src/text.ts';

type Meta = { finalUrl: string; contentType: string | null };

const LIMIT = 40;
const EXTRAS = [
  'https://react.dev/learn/thinking-in-react',
  'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch',
  'https://www.astralcodexten.com/p/the-psychopolitics-of-trauma',
  'https://stripe.com/blog/online-migrations',
];

const dir = new URL('../packages/core/fixtures/feeds/', import.meta.url);
const hosts = new Set<string>();
const picked: string[] = [];

for (const name of readdirSync(dir).filter((file) => file.endsWith('.meta.json')).sort()) {
  if (picked.length >= LIMIT - EXTRAS.length) break;
  const meta: Meta = JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
  const bytes = new Uint8Array(readFileSync(new URL(name.replace('.meta.json', '.body'), dir)));
  try {
    const raw = parseFeedBody(decodeBody(bytes, meta.contentType));
    const { items } = await normalizeFeed(raw, { feedUrl: meta.finalUrl, fetchedAt: new Date('2026-11-20T12:00:00Z') });
    const candidate = items.find((item) => item.url && needsExtraction(item.content_html));
    if (!candidate?.url) continue;
    const host = new URL(candidate.url).hostname;
    if (hosts.has(host)) continue;
    hosts.add(host);
    picked.push(candidate.url);
  } catch (error) {
    if (!(error instanceof NotAFeedError)) throw error;
  }
}

writeFileSync('docs/spikes/B-urls.txt', [...picked, ...EXTRAS].join('\n') + '\n');
console.log(`${picked.length} from fixtures + ${EXTRAS.length} extras`);
