import { isPrivateFeedUrl, normalizeUrl } from './url.ts';
import { directFeedUrl, discover } from './discover.ts';
import { sha256Hex } from './hash.ts';
import { normalizeFeed } from './normalize.ts';
import { refreshFeed } from './refresh.ts';
import { FetchError, maxAgeSeconds, safeFetch, type Fetcher } from './safe-fetch.ts';
import { NEW_FEED, nextUpdate } from './schedule.ts';
import type { FeedStore } from './store.ts';
import type { InputKind } from './types.ts';

export const FRESH_MS = 15 * 60 * 1000;

export type IngestResult =
  | { result: 'found' | 'discovered'; inputKind: InputKind; feedId: string; inserted: number; isPrivate: boolean }
  | { result: 'no_feed'; inputKind: InputKind; domain: string }
  | { result: 'error'; reason: string };

export type IngestDeps = {
  store: FeedStore;
  fetcher?: Fetcher;
  now?: () => Date;
  random?: () => number;
  userId?: string;
  isPrivate?: boolean;
};

export async function ingestUrl(input: string, deps: IngestDeps): Promise<IngestResult> {
  const { store, fetcher = safeFetch, now = () => new Date(), random = Math.random, userId } = deps;
  const typed = normalizeUrl(input);
  if (!typed) return { result: 'error', reason: 'invalid_url' };
  const requestedPrivate = Boolean(deps.isPrivate) || isPrivateFeedUrl(input) || isPrivateFeedUrl(typed);
  if (requestedPrivate && !userId) return { result: 'error', reason: 'private_requires_user' };
  const direct = requestedPrivate ? null : directFeedUrl(typed);
  const url = direct ?? typed;

  try {
    const candidate = (await store.find(url, userId)) ?? (direct ? await store.find(typed, userId) : null);
    const known = candidate && (!requestedPrivate || candidate.owner_id !== null) ? candidate : null;
    if (known) {
      const fresh = known.last_fetched_at !== null && now().getTime() - Date.parse(known.last_fetched_at) < FRESH_MS;
      const report = fresh ? null : await refreshFeed(known, { store, fetcher, now, random });
      const inputKind: InputKind = direct ? 'platform' : known.url === url ? 'feed' : 'page';
      return {
        result: 'found',
        inputKind,
        feedId: known.id,
        inserted: report?.inserted ?? 0,
        isPrivate: known.owner_id !== null,
      };
    }

    const found = await discover(url, fetcher);
    const inputKind: InputKind = direct ? 'platform' : found.kind === 'feed' && !found.site ? 'feed' : 'page';
    if (found.kind === 'no_feed') return { result: 'no_feed', inputKind, domain: new URL(typed).hostname };
    if (found.kind === 'not_modified') return { result: 'error', reason: 'unexpected_304' };
    const isPrivate =
      requestedPrivate || [found.res.url, found.res.canonicalUrl, ...found.res.visited].some(isPrivateFeedUrl);
    if (isPrivate && !userId) return { result: 'error', reason: 'private_requires_user' };

    const fetchedAt = now();
    const { feed, items } = await normalizeFeed(found.raw, {
      feedUrl: found.res.canonicalUrl,
      fetchedAt,
      firstIngest: true,
      site: found.site,
    });
    const aliases = isPrivate
      ? []
      : [...new Set([typed, url, ...found.res.visited].map(normalizeUrl))].filter(
          (alias): alias is string => alias !== null && alias !== feed.url,
        );
    const ownerId = isPrivate ? (userId ?? null) : null;
    const saved = await store.save(
      {
        ...feed,
        etag: found.res.headers.get('etag'),
        last_modified: found.res.headers.get('last-modified'),
        content_hash: await sha256Hex(found.res.bytes),
        last_status: found.res.status,
      },
      items,
      aliases,
      undefined,
      ownerId,
    );
    await store.record(
      saved.feedId,
      nextUpdate(
        NEW_FEED,
        {
          kind: 'fetched',
          status: found.res.status,
          ms: 0,
          published: items.map((item) => item.published_at),
          ttlMinutes: found.raw.ttl ?? null,
          maxAgeS: maxAgeSeconds(found.res.headers.get('cache-control')),
          movedTo: null,
        },
        { now: fetchedAt, random: random(), followers: 0 },
      ),
    );

    return { result: 'discovered', inputKind, feedId: saved.feedId, inserted: saved.inserted, isPrivate };
  } catch (error) {
    if (error instanceof FetchError) {
      return { result: 'error', reason: error.status ? `${error.reason} ${error.status}` : error.reason };
    }
    return { result: 'error', reason: error instanceof Error ? error.message : String(error) };
  }
}
