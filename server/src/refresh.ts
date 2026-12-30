import { sha256Hex } from './hash.ts';
import { normalizeFeed } from './normalize.ts';
import { NotAFeedError, parseFeedBody } from './parse.ts';
import { mapPool } from './pool.ts';
import { decodeBody, FetchError, maxAgeSeconds, retryAfterSeconds, safeFetch, type Fetcher } from './safe-fetch.ts';
import { nextUpdate, type FetchOutcome } from './schedule.ts';
import type { DueFeed, FeedStore } from './store.ts';
import { isPrivateFeedUrl } from './url.ts';

export type RefreshDeps = { store: FeedStore; fetcher?: Fetcher; now?: () => Date; random?: () => number };

export type RefreshReport = {
  feedId: string;
  outcome: FetchOutcome['kind'];
  inserted: number;
  movedTo: string | null;
  bytes: number;
};

function failureOf(error: Error, ms: number, now: Date): FetchOutcome {
  if (error instanceof FetchError && (error.status === 429 || error.status === 503)) {
    return { kind: 'throttled', status: error.status, retryAfterS: retryAfterSeconds(error.retryAfter ?? null, now) };
  }
  if (error instanceof FetchError) return { kind: 'failed', status: error.status ?? null, reason: error.reason, ms };
  if (error instanceof NotAFeedError) return { kind: 'failed', status: null, reason: 'not_a_feed', ms };
  throw error;
}

export async function refreshFeed(feed: DueFeed, deps: RefreshDeps): Promise<RefreshReport> {
  const { store, fetcher = safeFetch, now = () => new Date(), random = Math.random } = deps;
  const started = performance.now();
  let outcome: FetchOutcome;
  let inserted = 0;
  let bytes = 0;

  try {
    const res = await fetcher(feed.url, { etag: feed.etag, lastModified: feed.last_modified });
    const ms = performance.now() - started;
    bytes = res.bytes.length;
    const candidateMove = res.canonicalUrl !== feed.url ? res.canonicalUrl : null;
    const movedTo = !feed.owner_id && candidateMove && isPrivateFeedUrl(candidateMove) ? null : candidateMove;
    const hash = res.status === 304 ? null : await sha256Hex(res.bytes);

    if (hash === null || hash === feed.content_hash) {
      outcome = { kind: 'unchanged', status: res.status, ms, movedTo };
    } else {
      const raw = parseFeedBody(decodeBody(res.bytes, res.headers.get('content-type')));
      const { feed: row, items } = await normalizeFeed(raw, { feedUrl: feed.url, fetchedAt: now() });
      const saved = await store.save(
        {
          ...row,
          etag: res.headers.get('etag'),
          last_modified: res.headers.get('last-modified'),
          content_hash: hash,
          last_status: res.status,
        },
        items,
        [],
        feed.id,
      );
      inserted = saved.inserted;
      outcome = {
        kind: 'fetched',
        status: res.status,
        ms,
        published: items.map((item) => item.published_at),
        ttlMinutes: raw.ttl ?? null,
        maxAgeS: maxAgeSeconds(res.headers.get('cache-control')),
        movedTo,
      };
    }
  } catch (error) {
    outcome = failureOf(error instanceof Error ? error : new Error(String(error)), performance.now() - started, now());
  }

  const update = nextUpdate(feed, outcome, { now: now(), random: random(), followers: Number(feed.followers) });
  await store.record(feed.id, update);
  const movedTo = update.move_to ? await store.moveUrl(feed.id, update.move_to) : null;
  return { feedId: feed.id, outcome: outcome.kind, inserted, movedTo, bytes };
}

export async function deferFeed(feed: DueFeed, deps: Pick<RefreshDeps, 'store' | 'now' | 'random'>): Promise<RefreshReport> {
  const { store, now = () => new Date(), random = Math.random } = deps;
  const update = nextUpdate(
    feed,
    { kind: 'throttled', status: null, retryAfterS: null },
    { now: now(), random: random(), followers: Number(feed.followers) },
  );
  await store.record(feed.id, update);
  return { feedId: feed.id, outcome: 'throttled', inserted: 0, movedTo: null, bytes: 0 };
}

export type BatchOptions = RefreshDeps & { hostsAtOnce?: number; budgetMs?: number; clock?: () => number };

export type BatchResult = { reports: RefreshReport[]; errors: { feedId: string; message: string }[] };

function groupByHost(feeds: DueFeed[]): DueFeed[][] {
  const groups = new Map<string, DueFeed[]>();
  for (const feed of feeds) {
    const host = new URL(feed.url).hostname;
    groups.set(host, [...(groups.get(host) ?? []), feed]);
  }
  return [...groups.values()];
}

export async function refreshBatch(feeds: DueFeed[], options: BatchOptions): Promise<BatchResult> {
  const { hostsAtOnce = 8, budgetMs = 100_000, clock = Date.now, ...deps } = options;
  const started = clock();
  const reports: RefreshReport[] = [];
  const errors: BatchResult['errors'] = [];

  await mapPool(groupByHost(feeds), hostsAtOnce, async (group) => {
    let paused = false;
    for (const feed of group) {
      if (clock() - started > budgetMs) return;
      try {
        const report: RefreshReport = paused ? await deferFeed(feed, deps) : await refreshFeed(feed, deps);
        reports.push(report);
        paused ||= report.outcome === 'throttled';
      } catch (failure) {
        errors.push({ feedId: feed.id, message: failure instanceof Error ? failure.message : String(failure) });
      }
    }
  });

  return { reports, errors };
}
