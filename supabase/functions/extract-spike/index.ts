import type { Json } from '@better-rss/core/database.types.ts';
import { decodeBody } from '@better-rss/core/encoding.ts';
import { extract } from '@better-rss/server/extract.ts';
import { asObject, numberOr, stringsOf } from '@better-rss/server/json.ts';
import { mapPool } from '@better-rss/server/pool.ts';
import { safeFetch } from '@better-rss/server/safe-fetch.ts';
import { hasSpikeKey } from '../_shared/guard.ts';

export default {
  async fetch(req: Request): Promise<Response> {
    if (!hasSpikeKey(req, Deno.env.get('SPIKE_KEY'))) return new Response('unauthorized', { status: 401 });
    const body: Json = await req.json().catch(() => null);
    const options = asObject(body);
    const urls = stringsOf(options?.urls);
    const concurrency = numberOr(options?.concurrency, 2);
    const started = performance.now();

    const results = await mapPool(urls, concurrency, async (url) => {
      try {
        const res = await safeFetch(url);
        const page = await extract(decodeBody(res.bytes, res.headers.get('content-type')), res.url);
        const { html: _html, ...metrics } = page;
        return { url, ok: true, ...metrics };
      } catch (error) {
        return { url, ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    });
    return Response.json({ wallMs: Math.round(performance.now() - started), memory: Deno.memoryUsage(), results });
  },
};
