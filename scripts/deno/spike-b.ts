import { readFileSync } from 'node:fs';
import worker from '../../supabase/functions/extract-spike/index.ts';

type Result = { url: string; ok: boolean; ms?: number; words?: number; error?: string };
type Payload = { wallMs: number; memory: { rss: number }; results: Result[] };

const urls = readFileSync('docs/spikes/B-urls.txt', 'utf8').split('\n').map((line) => line.trim()).filter(Boolean);
const response = await worker.fetch(new Request('http://localhost/', { method: 'POST', body: JSON.stringify({ urls, concurrency: 2 }) }));
const payload: Payload = await response.json();

const ok = payload.results.filter((result) => result.ok);
const ms = ok.map((result) => result.ms ?? 0).sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      deno: Deno.version.deno,
      requested: urls.length,
      extracted: ok.length,
      failed: payload.results.filter((result) => !result.ok).length,
      ms: { p50: Math.round(ms[Math.floor(ms.length / 2)] ?? 0), p95: Math.round(ms[Math.floor(ms.length * 0.95)] ?? 0), max: Math.round(ms[ms.length - 1] ?? 0) },
      wallMs: payload.wallMs,
      rssMb: Math.round(payload.memory.rss / 1048576),
    },
    null,
    2,
  ),
);
