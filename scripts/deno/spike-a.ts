import { decodeBody } from '@better-rss/core/encoding.ts';
import { normalizeFeed } from '@better-rss/core/normalize.ts';
import { parseFeedBody } from '@better-rss/core/parse.ts';
import { safeFetch } from '@better-rss/server/safe-fetch.ts';

type Meta = { url: string; finalUrl: string; contentType: string | null };

const dir = new URL('../../packages/core/fixtures/feeds/', import.meta.url);
const fetchedAt = new Date('2026-11-20T12:00:00Z');

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
};

const rows: { name: string; bytes: number; ms: number; items: number }[] = [];
for (const entry of Deno.readDirSync(dir)) {
  if (!entry.name.endsWith('.meta.json')) continue;
  const meta: Meta = JSON.parse(Deno.readTextFileSync(new URL(entry.name, dir)));
  const bytes = Deno.readFileSync(new URL(entry.name.replace('.meta.json', '.body'), dir));
  const started = performance.now();
  try {
    const raw = parseFeedBody(decodeBody(bytes, meta.contentType));
    const { items } = await normalizeFeed(raw, { feedUrl: meta.finalUrl, fetchedAt });
    rows.push({ name: entry.name.replace('.meta.json', ''), bytes: bytes.byteLength, ms: performance.now() - started, items: items.length });
  } catch {
    continue;
  }
}

const times = rows.map((row) => row.ms);
const slowest = [...rows].sort((a, b) => b.ms - a.ms).slice(0, 5);
const paragraph = '<p>' + 'lorem ipsum dolor sit amet '.repeat(40) + '<a href="/x">link</a></p>';
const bigXml = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Big</title><link>https://big.example</link><description>d</description>${Array.from({ length: 40 }, (_, i) => `<item><title>Big ${i}</title><guid>b${i}</guid><content:encoded><![CDATA[${paragraph.repeat(200)}]]></content:encoded></item>`).join('')}</channel></rss>`;
const bigStarted = performance.now();
await normalizeFeed(parseFeedBody(bigXml), { feedUrl: 'https://big.example/feed', fetchedAt });
const bigMs = performance.now() - bigStarted;

const checks: Record<string, string> = {};
checks.latin1 = new TextDecoder('iso-8859-1').decode(new Uint8Array([0xe9])) === 'é' ? 'ok' : 'FAIL';
checks.windows1252 = new TextDecoder('windows-1252').decode(new Uint8Array([0x93])) === '“' ? 'ok' : 'FAIL';
try {
  const hop = await safeFetch('http://daringfireball.net/feeds/main');
  checks.dnsAndRedirects = `ok (status ${hop.status}, canonical ${hop.canonicalUrl}, ${hop.visited.length} hops, ${hop.bytes.byteLength} bytes)`;
} catch (error) {
  checks.dnsAndRedirects = `FAIL ${error instanceof Error ? error.message : String(error)}`;
}
try {
  await safeFetch('http://169.254.169.254/latest/meta-data');
  checks.ssrfBlocked = 'FAIL (fetched)';
} catch (error) {
  checks.ssrfBlocked = error instanceof Error && 'reason' in error ? `ok (${String(error.reason)})` : 'FAIL';
}

console.log(
  JSON.stringify(
    {
      deno: Deno.version.deno,
      feeds: rows.length,
      parseMs: { p50: percentile(times, 0.5), p95: percentile(times, 0.95), max: Math.max(...times), total: times.reduce((a, b) => a + b, 0) },
      slowest: slowest.map((row) => ({ ...row, ms: Math.round(row.ms) })),
      bigFeed: { bytes: bigXml.length, ms: Math.round(bigMs) },
      memoryMb: Math.round(Deno.memoryUsage().rss / 1048576),
      checks,
    },
    null,
    2,
  ),
);
