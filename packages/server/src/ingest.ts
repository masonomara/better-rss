import { sha256Hex } from '@better-rss/core/hash.ts';
import { normalizeFeed } from '@better-rss/core/normalize.ts';
import { normalizeUrl } from '@better-rss/core/url.ts';
import { discover } from './discover.ts';
import { FetchError, safeFetch, type Fetcher } from './safe-fetch.ts';
import type { FeedStore } from './store.ts';

export type IngestTimings = { fetchMs: number; parseMs: number; dbMs: number };

export type IngestResult =
  | {
      result: 'found' | 'discovered';
      feedId: string;
      title: string;
      feedUrl: string;
      inserted: number;
      total: number;
      timings: IngestTimings;
    }
  | { result: 'no_feed'; domain: string }
  | { result: 'error'; reason: string };

export type IngestDeps = { store: FeedStore; fetcher?: Fetcher; now?: () => Date };

export async function ingestUrl(input: string, deps: IngestDeps): Promise<IngestResult> {
  const { store, fetcher = safeFetch, now = () => new Date() } = deps;
  const url = normalizeUrl(input);
  if (!url) return { result: 'error', reason: 'invalid_url' };

  try {
    const known = await store.find(url);
    const started = performance.now();
    const found = await discover(
      known?.url ?? url,
      fetcher,
      known ? { etag: known.etag, lastModified: known.last_modified } : undefined,
    );
    const fetchMs = performance.now() - started;

    if (found.kind === 'no_feed') return { result: 'no_feed', domain: new URL(url).hostname };

    const unchanged = async (feedId: string, status: number): Promise<IngestResult> => {
      const touched = await store.touch(feedId, status);
      return {
        result: 'found',
        feedId,
        title: touched.title,
        feedUrl: touched.url,
        inserted: 0,
        total: touched.total,
        timings: { fetchMs, parseMs: 0, dbMs: 0 },
      };
    };

    if (found.kind === 'not_modified') {
      if (!known) return { result: 'error', reason: 'unexpected_304' };
      return unchanged(known.id, 304);
    }

    const contentHash = await sha256Hex(found.res.bytes);
    if (known && contentHash === known.content_hash && found.res.canonicalUrl === known.url) {
      return unchanged(known.id, found.res.status);
    }

    const parseStarted = performance.now();
    const { feed, items } = await normalizeFeed(found.raw, {
      feedUrl: found.res.canonicalUrl,
      fetchedAt: now(),
      site: found.site,
    });
    const parseMs = performance.now() - parseStarted;

    const dbStarted = performance.now();
    const aliases = [...new Set([url, ...found.res.visited, feed.url].map(normalizeUrl))].filter(
      (alias): alias is string => alias !== null && alias !== feed.url,
    );
    const saved = await store.save(
      {
        ...feed,
        etag: found.res.headers.get('etag'),
        last_modified: found.res.headers.get('last-modified'),
        content_hash: contentHash,
        last_status: found.res.status,
      },
      items,
      aliases,
    );

    return {
      result: known ? 'found' : 'discovered',
      feedId: saved.feedId,
      title: feed.title,
      feedUrl: feed.url,
      inserted: saved.inserted,
      total: items.length,
      timings: { fetchMs, parseMs, dbMs: performance.now() - dbStarted },
    };
  } catch (error) {
    if (error instanceof FetchError) return { result: 'error', reason: error.status ? `${error.reason} ${error.status}` : error.reason };
    return { result: 'error', reason: error instanceof Error ? error.message : String(error) };
  }
}
