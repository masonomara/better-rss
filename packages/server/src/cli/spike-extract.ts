import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decodeBody } from '@better-rss/core/encoding.ts';
import { extract } from '../extract.ts';
import { mapPool } from '../pool.ts';
import { safeFetch } from '../safe-fetch.ts';

const urls = readFileSync('docs/spikes/B-urls.txt', 'utf8').split('\n').map((line) => line.trim()).filter(Boolean);
const outDir = 'docs/spikes/B-outputs';
mkdirSync(outDir, { recursive: true });

const results = await mapPool(urls, 3, async (url) => {
  try {
    const res = await safeFetch(url);
    const page = await extract(decodeBody(res.bytes, res.headers.get('content-type')), res.url);
    const id = String(urls.indexOf(url) + 1).padStart(2, '0');
    writeFileSync(`${outDir}/${id}.html`, page.html);
    return { id, url, ok: true as const, title: page.title, words: page.words, linkDensity: +page.linkDensity.toFixed(3), score: +page.score.toFixed(3), ms: Math.round(page.ms) };
  } catch (error) {
    return { url, ok: false as const, error: error instanceof Error ? error.message : String(error) };
  }
});

writeFileSync('docs/spikes/B-results.json', JSON.stringify(results, null, 2) + '\n');
const good = results.filter((result) => result.ok);
console.log(`${good.length}/${results.length} extracted`);
process.exit(0);
