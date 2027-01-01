import { normalizeFeed, sha256Hex, type NormalizeContext } from './normalize.ts';
import { NotAFeedError, parseFeedBody } from './parse.ts';
import {
  decodeBody,
  FetchError,
  maxAgeSeconds,
  retryAfterSeconds,
  safeFetch,
  type Fetcher,
  type FetchResult,
} from './safe-fetch.ts';
import { nextUpdate, type FetchOutcome, type FeedUpdate, type ScheduleState } from './schedule.ts';
import type { DueFeed, FeedStore } from './store.ts';
import type { RawFeed } from './types.ts';
import { isPrivateFeedUrl } from './url.ts';

export type PersistFeedInput = {
  raw: RawFeed;
  res: FetchResult;
  feedUrl: string;
  contentHash?: string;
  firstIngest?: boolean;
  site?: NormalizeContext['site'];
  aliases?: string[];
  feedId?: string;
  ownerId?: string | null;
  state: ScheduleState;
  followers: number;
  ms: number;
  movedTo: string | null;
  fetchedAt: Date;
  random: number;
};

async function recordAndMove(store: FeedStore, feedId: string, update: FeedUpdate): Promise<string | null> {
  await store.record(feedId, update);
  return update.move_to ? store.moveUrl(feedId, update.move_to) : null;
}

export async function persistFeed(
  store: FeedStore,
  input: PersistFeedInput,
): Promise<{ feedId: string; inserted: number; movedTo: string | null }> {
  const { feed, items } = await normalizeFeed(input.raw, {
    feedUrl: input.feedUrl,
    fetchedAt: input.fetchedAt,
    firstIngest: input.firstIngest,
    site: input.site,
  });
  const saved = await store.save(
    {
      ...feed,
      etag: input.res.headers.get('etag'),
      last_modified: input.res.headers.get('last-modified'),
      content_hash: input.contentHash ?? (await sha256Hex(input.res.bytes)),
      last_status: input.res.status,
    },
    items,
    input.aliases ?? [],
    input.feedId,
    input.ownerId,
  );
  const update = nextUpdate(
    input.state,
    {
      kind: 'fetched',
      status: input.res.status,
      ms: input.ms,
      published: items.map((item) => item.published_at),
      ttlMinutes: input.raw.ttl ?? null,
      maxAgeS: maxAgeSeconds(input.res.headers.get('cache-control')),
      movedTo: input.movedTo,
    },
    { now: input.fetchedAt, random: input.random, followers: input.followers },
  );
  const movedTo = await recordAndMove(store, saved.feedId, update);
  return { feedId: saved.feedId, inserted: saved.inserted, movedTo };
}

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
  let bytes = 0;

  try {
    const res = await fetcher(feed.url, { etag: feed.etag, lastModified: feed.last_modified });
    const ms = performance.now() - started;
    bytes = res.bytes.length;
    const candidateMove = res.canonicalUrl !== feed.url ? res.canonicalUrl : null;
    const movedTo = !feed.owner_id && candidateMove && isPrivateFeedUrl(candidateMove) ? null : candidateMove;
    const hash = res.status === 304 ? null : await sha256Hex(res.bytes);

    if (hash !== null && hash !== feed.content_hash) {
      const raw = parseFeedBody(decodeBody(res.bytes, res.headers.get('content-type')));
      const saved = await persistFeed(store, {
        raw,
        res,
        feedUrl: feed.url,
        contentHash: hash,
        feedId: feed.id,
        state: feed,
        followers: Number(feed.followers),
        ms,
        movedTo,
        fetchedAt: now(),
        random: random(),
      });
      return { feedId: feed.id, outcome: 'fetched', inserted: saved.inserted, movedTo: saved.movedTo, bytes };
    }

    outcome = { kind: 'unchanged', status: res.status, ms, movedTo };
  } catch (error) {
    outcome = failureOf(error instanceof Error ? error : new Error(String(error)), performance.now() - started, now());
  }

  return settle(feed, outcome, bytes, { store, now, random });
}

/** Schedules the feed's next fetch after a fetch that saved no items. */
async function settle(
  feed: DueFeed,
  outcome: FetchOutcome,
  bytes: number,
  deps: Required<Omit<RefreshDeps, 'fetcher'>>,
): Promise<RefreshReport> {
  const update = nextUpdate(feed, outcome, { now: deps.now(), random: deps.random(), followers: Number(feed.followers) });
  const movedTo = await recordAndMove(deps.store, feed.id, update);
  return { feedId: feed.id, outcome: outcome.kind, inserted: 0, movedTo, bytes };
}

/** Skips the fetch for a feed whose host just throttled us, pushing it back as if it had been throttled too. */
function deferFeed(feed: DueFeed, deps: RefreshDeps): Promise<RefreshReport> {
  const { store, now = () => new Date(), random = Math.random } = deps;
  return settle(feed, { kind: 'throttled', status: null, retryAfterS: null }, 0, { store, now, random });
}

export type BatchOptions = RefreshDeps & { hostsAtOnce?: number; budgetMs?: number; clock?: () => number };

export type BatchResult = { reports: RefreshReport[]; errors: { feedId: string; message: string }[] };

function groupByHost(feeds: DueFeed[]): DueFeed[][] {
  const groups = new Map<string, DueFeed[]>();
  for (const feed of feeds) {
    const host = new URL(feed.url).hostname;
    const list = groups.get(host);
    if (list) list.push(feed);
    else groups.set(host, [feed]);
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

export async function mapPool<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index] as T);
    }
  });
  await Promise.all(workers);
  return results;
}
