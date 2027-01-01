import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type ImportOutcome, type ImportStore, type QueuedImport, runImports } from '@better-rss/server/importer.ts';
import type { FeedStore } from '@better-rss/server/store.ts';
import { fixtureFetcher } from './support.ts';

const feeds: FeedStore = {
  claim: async () => [],
  find: async () => null,
  save: async () => ({ feedId: 'new-feed', inserted: 1 }),
  record: async () => {},
  moveUrl: async (_id, url) => url,
};

function queue(rows: QueuedImport[]) {
  const finished: { id: number; status: ImportOutcome; feedId: string | null }[] = [];
  const store: ImportStore = {
    claim: async () => rows,
    finish: async (id, status, feedId) => {
      finished.push({ id, status, feedId });
    },
  };
  return { store, finished };
}

describe('runImports', () => {
  it('follows a discovered feed, marks a site without one, and errors an unreachable one', async () => {
    const { store, finished } = queue([
      { id: 1, user_id: 'u', url: 'https://blog.test/feed', tag: 'Tech' },
      { id: 2, user_id: 'u', url: 'https://nofeed.test/', tag: null },
      { id: 3, user_id: 'u', url: 'https://down.test/', tag: null },
    ]);
    const fetcher = fixtureFetcher({
      'https://blog.test/feed': {
        body: JSON.stringify({
          version: 'https://jsonfeed.org/version/1.1',
          title: 'Blog',
          items: [{ id: '1', url: 'https://blog.test/1', title: 'Hello' }],
        }),
        type: 'application/feed+json',
      },
      'https://nofeed.test/': { body: '<html><head><title>x</title></head><body>hi</body></html>' },
    });
    const run = await runImports({
      store,
      ingest: { store: feeds, fetcher, now: () => new Date('2026-12-01T00:00:00Z') },
    });
    assert.deepStrictEqual(run, { claimed: 3, followed: 1, no_feed: 1, errors: 1 });
    assert.deepStrictEqual(
      finished.sort((a, b) => a.id - b.id),
      [
        { id: 1, status: 'followed', feedId: 'new-feed' },
        { id: 2, status: 'no_feed', feedId: null },
        { id: 3, status: 'error', feedId: null },
      ],
    );
  });

  it('forwards userId so private URLs imported via OPML are saved private', async () => {
    const owners: (string | null | undefined)[] = [];
    const aliasesSeen: string[][] = [];
    const trackingFeeds: FeedStore = {
      ...feeds,
      save: async ({ aliases, ownerId }) => {
        owners.push(ownerId);
        aliasesSeen.push(aliases);
        return { feedId: 'private-feed', inserted: 1 };
      },
    };
    const url = 'https://example.com/feed?token=secret';
    const { store, finished } = queue([{ id: 1, user_id: 'u-42', url, tag: 'Paid' }]);
    const fetcher = fixtureFetcher({
      [url]: {
        body: JSON.stringify({
          version: 'https://jsonfeed.org/version/1.1',
          title: 'Paid Blog',
          items: [{ id: '1', url: 'https://example.com/1', title: 'Member Post' }],
        }),
        type: 'application/feed+json',
      },
    });
    const run = await runImports({
      store,
      ingest: { store: trackingFeeds, fetcher, now: () => new Date('2026-12-01T00:00:00Z') },
    });
    assert.deepStrictEqual(run, { claimed: 1, followed: 1, no_feed: 0, errors: 0 });
    assert.deepStrictEqual(finished, [{ id: 1, status: 'followed', feedId: 'private-feed' }]);
    assert.deepStrictEqual(owners, ['u-42']);
    assert.deepStrictEqual(aliasesSeen, [[]]);
  });
});
