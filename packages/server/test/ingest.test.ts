import { describe, expect, it } from 'vitest';
import { sha256Hex } from '@better-rss/core/hash.ts';
import type { FeedUpdate } from '@better-rss/core/schedule.ts';
import type { ItemRow } from '@better-rss/core/types.ts';
import { FRESH_MS, ingestUrl } from '@better-rss/server/ingest.ts';
import { FetchError } from '@better-rss/server/safe-fetch.ts';
import type { DueFeed, FeedStore, SavedFeed } from '@better-rss/server/store.ts';
import { fixture, fixtureFetcher } from './support.ts';

const now = () => new Date('2026-11-20T12:00:00Z');
const rss = 'application/rss+xml';

type Saved = { feed: SavedFeed; items: ItemRow[]; aliases: string[]; feedId: string | undefined };

export const knownFeed = (overrides: Partial<DueFeed> = {}): DueFeed => ({
  id: 'k1',
  url: 'https://blog.test/feed',
  etag: null,
  last_modified: null,
  content_hash: 'old',
  last_fetched_at: new Date(now().getTime() - 2 * FRESH_MS).toISOString(),
  fetch_interval_s: 3600,
  consecutive_errors: 0,
  gone_since: null,
  fetch_ms_avg: null,
  redirect_url: null,
  redirect_hits: 0,
  followers: 5,
  ...overrides,
});

function fakeStore(known: DueFeed | null = null) {
  const saves: Saved[] = [];
  const records: { feedId: string; update: FeedUpdate }[] = [];
  const finds: string[] = [];
  const store: FeedStore = {
    find: async (url) => {
      finds.push(url);
      return known;
    },
    save: async (feed, items, aliases, feedId) => {
      saves.push({ feed, items, aliases, feedId });
      return { feedId: feedId ?? 'feed-1', inserted: items.length };
    },
    record: async (feedId, update) => {
      records.push({ feedId, update });
    },
    moveUrl: async (feedId) => feedId,
  };
  return { store, saves, records, finds };
}

describe('ingestUrl', () => {
  it('rejects input that is not a URL', async () => {
    const { store } = fakeStore();
    expect(await ingestUrl('not a url', { store, fetcher: fixtureFetcher({}), now })).toEqual({ result: 'error', reason: 'invalid_url' });
  });

  it('reports no_feed with the domain and input kind', async () => {
    const { store } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://example.test/': { body: fixture('pages/no-feed.html') } });
    expect(await ingestUrl('example.test', { store, fetcher, now })).toEqual({ result: 'no_feed', inputKind: 'page', domain: 'example.test' });
  });

  it('discovers a new feed, saving validators, hash and deduplicated aliases, and schedules it', async () => {
    const { store, saves, records } = fakeStore();
    const fetcher = fixtureFetcher({
      'https://blog.test/': { body: fixture('pages/wordpress.html') },
      'https://blog.test/feed/': { body: fixture('cases/nyt-pipes.xml'), type: rss, etag: '"abc"', lastModified: 'Fri, 20 Nov 2026 09:00:00 GMT' },
    });
    const result = await ingestUrl('blog.test', { store, fetcher, now, random: () => 0.5 });
    expect(result).toEqual({ result: 'discovered', inputKind: 'page', feedId: 'feed-1', inserted: 2 });
    const saved = saves[0];
    expect(saved?.feedId).toBeUndefined();
    expect(saved?.feed).toMatchObject({
      url: 'https://blog.test/feed/',
      etag: '"abc"',
      last_modified: 'Fri, 20 Nov 2026 09:00:00 GMT',
      last_status: 200,
      content_hash: await sha256Hex(fixture('cases/nyt-pipes.xml')),
    });
    expect(saved?.aliases).toEqual(['https://blog.test/', 'https://blog.test/feed']);
    expect(saved?.items.every((item) => item.first_seen_at === now().toISOString())).toBe(true);
    expect(records).toHaveLength(1);
    expect(records[0]?.feedId).toBe('feed-1');
    expect(records[0]?.update.success).toBe(true);
    expect(Date.parse(records[0]?.update.next_fetch_at ?? '')).toBeGreaterThan(now().getTime());
  });

  it('sorts a new feed by publish date', async () => {
    const { store, saves } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    const items = saves[0]?.items ?? [];
    expect(items).toHaveLength(2);
    expect(items.every((item) => item.sort_at === item.published_at)).toBe(true);
  });

  it('reports a pasted feed URL as a feed input', async () => {
    const { store } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    expect(await ingestUrl('https://blog.test/feed', { store, fetcher, now })).toMatchObject({ result: 'discovered', inputKind: 'feed' });
  });

  it('resolves a platform URL straight to its feed', async () => {
    const { store, finds } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://astro.substack.com/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    const result = await ingestUrl('https://astro.substack.com/p/some-post', { store, fetcher, now });
    expect(result).toMatchObject({ result: 'discovered', inputKind: 'platform' });
    expect(fetcher.calls).toEqual(['https://astro.substack.com/feed']);
    expect(finds[0]).toBe('https://astro.substack.com/feed');
  });

  it('answers from the catalog without fetching when the feed is fresh', async () => {
    const fresh = knownFeed({ last_fetched_at: new Date(now().getTime() - FRESH_MS / 2).toISOString() });
    const { store, saves, records } = fakeStore(fresh);
    const fetcher = fixtureFetcher({});
    const result = await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    expect(result).toEqual({ result: 'found', inputKind: 'feed', feedId: 'k1', inserted: 0 });
    expect(fetcher.calls).toEqual([]);
    expect(saves).toHaveLength(0);
    expect(records).toHaveLength(0);
  });

  it('refreshes a stale known feed by id and reports found', async () => {
    const { store, saves, records } = fakeStore(knownFeed());
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    const result = await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    expect(result).toMatchObject({ result: 'found', inserted: 2 });
    expect(saves[0]?.feedId).toBe('k1');
    expect(saves[0]?.aliases).toEqual([]);
    expect(records[0]?.feedId).toBe('k1');
  });

  it('keeps the arrival rule when refreshing a known feed', async () => {
    const { store, saves } = fakeStore(knownFeed());
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    const items = saves[0]?.items ?? [];
    expect(items).toHaveLength(2);
    expect(items.every((item) => item.sort_at === now().toISOString())).toBe(true);
  });

  it('fetches the known feed URL when the input was an alias', async () => {
    const { store } = fakeStore(knownFeed());
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    const result = await ingestUrl('https://blog.test/', { store, fetcher, now });
    expect(fetcher.calls).toEqual(['https://blog.test/feed']);
    expect(result).toMatchObject({ result: 'found', inputKind: 'page' });
  });

  it('maps fetch failures to their reason', async () => {
    const { store } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://down.test/': { error: new FetchError('timeout') } });
    expect(await ingestUrl('down.test', { store, fetcher, now })).toEqual({ result: 'error', reason: 'timeout' });
  });

  it('surfaces store failures as errors', async () => {
    const { store } = fakeStore();
    store.save = async () => {
      throw new Error('db down');
    };
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    expect(await ingestUrl('https://blog.test/feed', { store, fetcher, now })).toEqual({ result: 'error', reason: 'db down' });
  });
});
