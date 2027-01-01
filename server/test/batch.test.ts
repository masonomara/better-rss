import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { refreshBatch } from '@better-rss/server/refresh.ts';
import { FetchError, type Fetcher, type FetchResult } from '@better-rss/server/safe-fetch.ts';
import type { DueFeed, FeedStore } from '@better-rss/server/store.ts';
import { encode, SAMPLE_RSS } from './support.ts';

const feed = (id: string, url: string): DueFeed => ({
  id,
  url,
  etag: null,
  last_modified: null,
  content_hash: null,
  last_fetched_at: null,
  fetch_interval_s: 3600,
  consecutive_errors: 0,
  gone_since: null,
  fetch_ms_avg: null,
  redirect_url: null,
  redirect_hits: 0,
  followers: 5,
  owner_id: null,
});

const now = () => new Date('2026-11-20T12:00:00Z');

/** Hands out `feeds` when the batch claims its work, and remembers the limit it asked for. */
function claiming(store: FeedStore, feeds: DueFeed[]) {
  const limits: number[] = [];
  const claimed: FeedStore = {
    ...store,
    claim: async (limit) => {
      limits.push(limit);
      return feeds;
    },
  };
  return { store: claimed, limits };
}

function harness(options: { throttleHosts?: string[]; failStoreFor?: string } = {}) {
  const active = new Map<string, number>();
  const peak = new Map<string, number>();
  const fetched: string[] = [];
  const recorded: { id: string; error: string | null }[] = [];

  const fetcher: Fetcher = async (url) => {
    const host = new URL(url).hostname;
    fetched.push(url);
    active.set(host, (active.get(host) ?? 0) + 1);
    peak.set(host, Math.max(peak.get(host) ?? 0, active.get(host) ?? 0));
    await new Promise((resolve) => setTimeout(resolve, 5));
    active.set(host, (active.get(host) ?? 1) - 1);
    if (options.throttleHosts?.includes(host)) throw new FetchError('http', 'HTTP 429', 429, '60');
    const result: FetchResult = {
      status: 200,
      url,
      canonicalUrl: url,
      visited: [url],
      headers: new Headers({ 'content-type': 'application/rss+xml' }),
      bytes: encode(SAMPLE_RSS),
    };
    return result;
  };

  const store: FeedStore = {
    claim: async () => [],
    find: async () => null,
    save: async ({ items, feedId }) => {
      if (feedId === options.failStoreFor) throw new Error('db down');
      return { feedId: feedId ?? 'x', inserted: items.length };
    },
    record: async (feedId, update) => {
      recorded.push({ id: feedId, error: update.last_error });
    },
    moveUrl: async (feedId) => feedId,
  };

  return { fetcher, store, fetched, peak, recorded };
}

describe('refreshBatch', () => {
  it('fetches one feed at a time per host but hosts in parallel', async () => {
    const { fetcher, store, peak } = harness();
    const feeds = [
      feed('a1', 'https://a.test/1'),
      feed('a2', 'https://a.test/2'),
      feed('a3', 'https://a.test/3'),
      feed('b1', 'https://b.test/1'),
      feed('b2', 'https://b.test/2'),
    ];
    const batch = claiming(store, feeds);
    const { claimed, reports } = await refreshBatch({ store: batch.store, limit: 40, fetcher, now, random: () => 0.5 });
    assert.deepStrictEqual(batch.limits, [40]);
    assert.strictEqual(claimed, 5);
    assert.strictEqual(reports.length, 5);
    assert.strictEqual(peak.get('a.test'), 1);
    assert.strictEqual(peak.get('b.test'), 1);
  });

  it('pauses a host after a 429 and defers its remaining feeds without fetching', async () => {
    const { fetcher, store, fetched, recorded } = harness({ throttleHosts: ['a.test'] });
    const feeds = [feed('a1', 'https://a.test/1'), feed('a2', 'https://a.test/2'), feed('b1', 'https://b.test/1')];
    const { reports } = await refreshBatch({
      store: claiming(store, feeds).store,
      limit: 40,
      fetcher,
      now,
      random: () => 0.5,
    });
    assert.deepStrictEqual(fetched.sort(), ['https://a.test/1', 'https://b.test/1']);
    assert.deepStrictEqual(
      reports
        .filter((report) => report.outcome === 'throttled')
        .map((report) => report.feedId)
        .sort(),
      ['a1', 'a2'],
    );
    assert.strictEqual(reports.find((report) => report.feedId === 'b1')?.outcome, 'fetched');
    assert.deepStrictEqual(
      recorded
        .filter((entry) => entry.error === 'throttled')
        .map((entry) => entry.id)
        .sort(),
      ['a1', 'a2'],
    );
  });

  it('counts an exception and keeps going with the rest of the batch', async () => {
    const { fetcher, store } = harness({ failStoreFor: 'a1' });
    const feeds = [feed('a1', 'https://a.test/1'), feed('a2', 'https://a.test/2'), feed('b1', 'https://b.test/1')];
    const { reports, errors } = await refreshBatch({
      store: claiming(store, feeds).store,
      limit: 40,
      fetcher,
      now,
      random: () => 0.5,
    });
    assert.deepStrictEqual(errors, [{ feedId: 'a1', message: 'db down' }]);
    assert.deepStrictEqual(reports.map((report) => report.feedId).sort(), ['a2', 'b1']);
  });

  it('stops starting fetches once the budget is spent', async () => {
    const { fetcher, store, fetched } = harness();
    let tick = 0;
    const ticking = () => new Date(now().getTime() + tick++ * 60_000);
    const feeds = [feed('a1', 'https://a.test/1'), feed('a2', 'https://a.test/2'), feed('a3', 'https://a.test/3')];
    const { reports } = await refreshBatch({
      store: claiming(store, feeds).store,
      limit: 40,
      fetcher,
      now: ticking,
      random: () => 0.5,
      budgetMs: 100_000,
    });
    assert.ok(reports.length < 3);
    assert.strictEqual(fetched.length, reports.length);
  });
});
