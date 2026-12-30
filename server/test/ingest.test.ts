import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ItemRow } from '../src/types.ts';
import { sha256Hex } from '@better-rss/server/hash.ts';
import { FRESH_MS, ingestUrl } from '@better-rss/server/ingest.ts';
import { FetchError } from '@better-rss/server/safe-fetch.ts';
import type { FeedUpdate } from '@better-rss/server/schedule.ts';
import type { DueFeed, FeedStore, SavedFeed } from '@better-rss/server/store.ts';
import { encode, fixtureFetcher, SAMPLE_RSS } from './support.ts';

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
  owner_id: null,
  ...overrides,
});

function fakeStore(known: DueFeed | null = null) {
  const saves: (Saved & { ownerId: string | null | undefined })[] = [];
  const records: { feedId: string; update: FeedUpdate }[] = [];
  const finds: { url: string; userId: string | undefined }[] = [];
  const store: FeedStore = {
    find: async (url, userId) => {
      finds.push({ url, userId });
      return known;
    },
    save: async (feed, items, aliases, feedId, ownerId) => {
      saves.push({ feed, items, aliases, feedId, ownerId });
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
    assert.deepStrictEqual(await ingestUrl('not a url', { store, fetcher: fixtureFetcher({}), now }), { result: 'error', reason: 'invalid_url' });
  });

  it('reports no_feed with the domain and input kind', async () => {
    const { store } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://example.test/': { body: '<html></html>' } });
    assert.deepStrictEqual(await ingestUrl('example.test', { store, fetcher, now }), { result: 'no_feed', inputKind: 'page', domain: 'example.test' });
  });

  it('discovers a new feed, saving validators, hash and deduplicated aliases, and schedules it', async () => {
    const { store, saves, records } = fakeStore();
    const fetcher = fixtureFetcher({
      'https://blog.test/': { body: '<link rel="alternate" type="application/rss+xml" href="https://blog.test/feed/">' },
      'https://blog.test/feed/': { body: SAMPLE_RSS, type: rss, etag: '"abc"', lastModified: 'Fri, 20 Nov 2026 09:00:00 GMT' },
    });
    const result = await ingestUrl('blog.test', { store, fetcher, now, random: () => 0.5 });
    assert.deepStrictEqual(result, { result: 'discovered', inputKind: 'page', feedId: 'feed-1', inserted: 2, isPrivate: false });
    const saved = saves[0];
    assert.strictEqual(saved?.feedId, undefined);
    assert.partialDeepStrictEqual(saved?.feed, {
      url: 'https://blog.test/feed/',
      etag: '"abc"',
      last_modified: 'Fri, 20 Nov 2026 09:00:00 GMT',
      last_status: 200,
      content_hash: await sha256Hex(encode(SAMPLE_RSS)),
    });
    assert.deepStrictEqual(saved?.aliases, ['https://blog.test/', 'https://blog.test/feed']);
    assert.strictEqual(saved?.items.every((item) => item.first_seen_at === now().toISOString()), true);
    assert.strictEqual(records.length, 1);
    assert.strictEqual(records[0]?.feedId, 'feed-1');
    assert.strictEqual(records[0]?.update.success, true);
    assert.ok(Date.parse(records[0]?.update.next_fetch_at ?? '') > now().getTime());
  });

  it('sorts a new feed by publish date', async () => {
    const { store, saves } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: SAMPLE_RSS, type: rss } });
    await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    const items = saves[0]?.items ?? [];
    assert.strictEqual(items.length, 2);
    assert.strictEqual(items.every((item) => item.sort_at === item.published_at), true);
  });

  it('reports a pasted feed URL as a feed input', async () => {
    const { store } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: SAMPLE_RSS, type: rss } });
    assert.partialDeepStrictEqual(await ingestUrl('https://blog.test/feed', { store, fetcher, now }), { result: 'discovered', inputKind: 'feed' });
  });

  it('resolves a platform URL straight to its feed', async () => {
    const { store, finds } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://astro.substack.com/feed': { body: SAMPLE_RSS, type: rss } });
    const result = await ingestUrl('https://astro.substack.com/p/some-post', { store, fetcher, now });
    assert.partialDeepStrictEqual(result, { result: 'discovered', inputKind: 'platform' });
    assert.deepStrictEqual(fetcher.calls, ['https://astro.substack.com/feed']);
    assert.strictEqual(finds[0]?.url, 'https://astro.substack.com/feed');
  });

  it('answers from the catalog without fetching when the feed is fresh', async () => {
    const fresh = knownFeed({ last_fetched_at: new Date(now().getTime() - FRESH_MS / 2).toISOString() });
    const { store, saves, records } = fakeStore(fresh);
    const fetcher = fixtureFetcher({});
    const result = await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    assert.deepStrictEqual(result, { result: 'found', inputKind: 'feed', feedId: 'k1', inserted: 0, isPrivate: false });
    assert.deepStrictEqual(fetcher.calls, []);
    assert.strictEqual(saves.length, 0);
    assert.strictEqual(records.length, 0);
  });

  it('refreshes a stale known feed by id and reports found', async () => {
    const { store, saves, records } = fakeStore(knownFeed());
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: SAMPLE_RSS, type: rss } });
    const result = await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    assert.partialDeepStrictEqual(result, { result: 'found', inserted: 2 });
    assert.strictEqual(saves[0]?.feedId, 'k1');
    assert.deepStrictEqual(saves[0]?.aliases, []);
    assert.strictEqual(records[0]?.feedId, 'k1');
  });

  it('keeps the arrival rule when refreshing a known feed', async () => {
    const { store, saves } = fakeStore(knownFeed());
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: SAMPLE_RSS, type: rss } });
    await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    const items = saves[0]?.items ?? [];
    assert.strictEqual(items.length, 2);
    assert.strictEqual(items.every((item) => item.sort_at === now().toISOString()), true);
  });

  it('fetches the known feed URL when the input was an alias', async () => {
    const { store } = fakeStore(knownFeed());
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: SAMPLE_RSS, type: rss } });
    const result = await ingestUrl('https://blog.test/', { store, fetcher, now });
    assert.deepStrictEqual(fetcher.calls, ['https://blog.test/feed']);
    assert.partialDeepStrictEqual(result, { result: 'found', inputKind: 'page' });
  });

  it('maps fetch failures to their reason', async () => {
    const { store } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://down.test/': { error: new FetchError('timeout') } });
    assert.deepStrictEqual(await ingestUrl('down.test', { store, fetcher, now }), { result: 'error', reason: 'timeout' });
  });

  it('surfaces store failures as errors', async () => {
    const { store } = fakeStore();
    store.save = async () => {
      throw new Error('db down');
    };
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: SAMPLE_RSS, type: rss } });
    assert.deepStrictEqual(await ingestUrl('https://blog.test/feed', { store, fetcher, now }), { result: 'error', reason: 'db down' });
  });

  it('saves private URLs with ownerId and no aliases, and skips Substack /feed rewrite', async () => {
    const { store, saves, finds } = fakeStore();
    const url = 'https://news.substack.com/feed/private/secret123';
    const fetcher = fixtureFetcher({ [url]: { body: SAMPLE_RSS, type: rss } });
    const result = await ingestUrl(url, { store, fetcher, now, userId: 'u-1' });
    assert.deepStrictEqual(result, { result: 'discovered', inputKind: 'feed', feedId: 'feed-1', inserted: 2, isPrivate: true });
    assert.deepStrictEqual(finds, [{ url, userId: 'u-1' }]);
    assert.deepStrictEqual(fetcher.calls, [url]);
    assert.strictEqual(saves[0]?.ownerId, 'u-1');
    assert.deepStrictEqual(saves[0]?.aliases, []);
  });

  it('requires a userId for private URLs', async () => {
    const { store, saves, finds } = fakeStore();
    const fetcher = fixtureFetcher({});
    const result = await ingestUrl('https://news.substack.com/feed/private/secret123', { store, fetcher, now });
    assert.deepStrictEqual(result, { result: 'error', reason: 'private_requires_user' });
    assert.deepStrictEqual(finds, []);
    assert.deepStrictEqual(fetcher.calls, []);
    assert.deepStrictEqual(saves, []);
  });

  it('marks redirects to private URLs as private with no aliases', async () => {
    const { store, saves } = fakeStore();
    const fetcher = fixtureFetcher({
      'https://public.test/feed': {
        body: SAMPLE_RSS,
        type: rss,
        visited: ['https://public.test/feed', 'https://example.com/feed?token=secret'],
        finalUrl: 'https://example.com/feed?token=secret',
      },
    });
    const result = await ingestUrl('https://public.test/feed', { store, fetcher, now, userId: 'u-1' });
    assert.partialDeepStrictEqual(result, { result: 'discovered', isPrivate: true });
    assert.strictEqual(saves[0]?.ownerId, 'u-1');
    assert.deepStrictEqual(saves[0]?.aliases, []);
  });

  it('does not reuse a public feed row when caller explicitly requests private', async () => {
    const { store, saves } = fakeStore(knownFeed({ owner_id: null }));
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: SAMPLE_RSS, type: rss } });
    const result = await ingestUrl('https://blog.test/feed', { store, fetcher, now, userId: 'u-1', isPrivate: true });
    assert.partialDeepStrictEqual(result, { result: 'discovered', isPrivate: true });
    assert.strictEqual(saves[0]?.ownerId, 'u-1');
    assert.strictEqual(saves[0]?.feedId, undefined);
    assert.deepStrictEqual(saves[0]?.aliases, []);
  });
});
