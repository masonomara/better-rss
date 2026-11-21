import { describe, expect, it } from 'vitest';
import { sha256Hex } from '@better-rss/core/hash.ts';
import type { ItemRow } from '@better-rss/core/types.ts';
import { ingestUrl } from '@better-rss/server/ingest.ts';
import { FetchError } from '@better-rss/server/safe-fetch.ts';
import type { FeedStore, KnownFeed, SavedFeed } from '@better-rss/server/store.ts';
import { fixture, fixtureFetcher } from './support.ts';

const now = () => new Date('2026-11-20T12:00:00Z');
const rss = 'application/rss+xml';

type Saved = { feed: SavedFeed; items: ItemRow[]; aliases: string[] };

function fakeStore(known: KnownFeed | null = null) {
  const saves: Saved[] = [];
  const touches: { feedId: string; status: number }[] = [];
  const store: FeedStore = {
    find: async () => known,
    save: async (feed, items, aliases) => {
      saves.push({ feed, items, aliases });
      return { feedId: 'feed-1', inserted: items.length };
    },
    touch: async (feedId, status) => {
      touches.push({ feedId, status });
      return { title: 'Known', url: 'https://blog.test/feed', total: 7 };
    },
  };
  return { store, saves, touches };
}

describe('ingestUrl', () => {
  it('rejects input that is not a URL', async () => {
    const { store } = fakeStore();
    expect(await ingestUrl('not a url', { store, fetcher: fixtureFetcher({}), now })).toEqual({ result: 'error', reason: 'invalid_url' });
  });

  it('reports no_feed with the domain', async () => {
    const { store } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://example.test/': { body: fixture('pages/no-feed.html') } });
    expect(await ingestUrl('example.test', { store, fetcher, now })).toEqual({ result: 'no_feed', domain: 'example.test' });
  });

  it('discovers a new feed, saving validators, hash and deduplicated aliases', async () => {
    const { store, saves } = fakeStore();
    const fetcher = fixtureFetcher({
      'https://blog.test/': { body: fixture('pages/wordpress.html') },
      'https://blog.test/feed/': { body: fixture('cases/nyt-pipes.xml'), type: rss, etag: '"abc"', lastModified: 'Fri, 20 Nov 2026 09:00:00 GMT' },
    });
    const result = await ingestUrl('blog.test', { store, fetcher, now });
    expect(result).toMatchObject({ result: 'discovered', title: 'New York Times', feedUrl: 'https://blog.test/feed/', inserted: 2, total: 2 });
    const saved = saves[0];
    expect(saved?.feed).toMatchObject({
      url: 'https://blog.test/feed/',
      etag: '"abc"',
      last_modified: 'Fri, 20 Nov 2026 09:00:00 GMT',
      last_status: 200,
      content_hash: await sha256Hex(fixture('cases/nyt-pipes.xml')),
    });
    expect(saved?.aliases).toEqual(['https://blog.test/', 'https://blog.test/feed']);
    expect(saved?.items.every((item) => item.first_seen_at === now().toISOString())).toBe(true);
  });

  it('touches instead of saving on a 304', async () => {
    const known: KnownFeed = { id: 'k1', url: 'https://blog.test/feed', etag: '"v1"', last_modified: null, content_hash: 'x' };
    const { store, saves, touches } = fakeStore(known);
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss, etag: '"v1"' } });
    const result = await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    expect(result).toMatchObject({ result: 'found', inserted: 0, total: 7, title: 'Known' });
    expect(saves).toHaveLength(0);
    expect(touches).toEqual([{ feedId: 'k1', status: 304 }]);
    expect(fetcher.validators[0]).toEqual({ etag: '"v1"', lastModified: null });
  });

  it('touches instead of saving when the content hash is unchanged', async () => {
    const hash = await sha256Hex(fixture('cases/nyt-pipes.xml'));
    const known: KnownFeed = { id: 'k1', url: 'https://blog.test/feed', etag: null, last_modified: null, content_hash: hash };
    const { store, saves, touches } = fakeStore(known);
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    const result = await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    expect(result).toMatchObject({ result: 'found', inserted: 0 });
    expect(saves).toHaveLength(0);
    expect(touches).toEqual([{ feedId: 'k1', status: 200 }]);
  });

  it('saves again when the content changed and reports found', async () => {
    const known: KnownFeed = { id: 'k1', url: 'https://blog.test/feed', etag: null, last_modified: null, content_hash: 'old' };
    const { store, saves } = fakeStore(known);
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    const result = await ingestUrl('https://blog.test/feed', { store, fetcher, now });
    expect(result.result).toBe('found');
    expect(saves).toHaveLength(1);
  });

  it('fetches the known feed URL when the input was an alias', async () => {
    const known: KnownFeed = { id: 'k1', url: 'https://blog.test/feed', etag: null, last_modified: null, content_hash: 'old' };
    const { store } = fakeStore(known);
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    await ingestUrl('https://blog.test/', { store, fetcher, now });
    expect(fetcher.calls).toEqual(['https://blog.test/feed']);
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
