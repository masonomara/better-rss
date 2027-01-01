import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dueFeed, encode, fixtureFetcher, SAMPLE_RSS, stubFeedStore } from '../test/support.ts';
import type { DueFeed, FeedStore } from './feed-store.ts';
import { directFeedUrl, discover, FRESH_MS, ingestUrl, MAX_CANDIDATES, readHtmlHead } from './ingest.ts';
import { FetchError } from './safe-fetch.ts';
import type { FeedUpdate } from './schedule.ts';
import { sha256Hex } from './util.ts';

const now = () => new Date('2026-11-20T12:00:00Z');
const rss = 'application/rss+xml';

const knownFeed = (overrides: Partial<DueFeed> = {}): DueFeed =>
  dueFeed({
    id: 'k1',
    content_hash: 'old',
    last_fetched_at: new Date(now().getTime() - 2 * FRESH_MS).toISOString(),
    ...overrides,
  });

function fakeStore(known: DueFeed | null = null) {
  const saves: Parameters<FeedStore['save']>[0][] = [];
  const records: { feedId: string; update: FeedUpdate }[] = [];
  const finds: { url: string; userId: string | undefined }[] = [];
  const stub = stubFeedStore();
  const store = stubFeedStore({
    find: async (url, userId) => {
      finds.push({ url, userId });
      return known;
    },
    save: async (input) => {
      saves.push(input);
      return stub.save(input);
    },
    record: async (feedId, update) => {
      records.push({ feedId, update });
    },
  });
  return { store, saves, records, finds };
}

describe('ingestUrl', () => {
  it('rejects input that is not a URL', async () => {
    const { store } = fakeStore();
    assert.deepStrictEqual(await ingestUrl('not a url', { store, fetcher: fixtureFetcher({}), now }), {
      result: 'error',
      reason: 'invalid_url',
    });
  });

  it('reports no_feed with the domain and input kind', async () => {
    const { store } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://example.test/': { body: '<html></html>' } });
    assert.deepStrictEqual(await ingestUrl('example.test', { store, fetcher, now }), {
      result: 'no_feed',
      inputKind: 'page',
      domain: 'example.test',
    });
  });

  it('discovers a new feed, saving validators, hash and deduplicated aliases, and schedules it', async () => {
    const { store, saves, records } = fakeStore();
    const fetcher = fixtureFetcher({
      'https://blog.test/': {
        body: '<link rel="alternate" type="application/rss+xml" href="https://blog.test/feed/">',
      },
      'https://blog.test/feed/': {
        body: SAMPLE_RSS,
        type: rss,
        etag: '"abc"',
        lastModified: 'Fri, 20 Nov 2026 09:00:00 GMT',
      },
    });
    const result = await ingestUrl('blog.test', { store, fetcher, now, random: () => 0.5 });
    assert.deepStrictEqual(result, {
      result: 'discovered',
      inputKind: 'page',
      feedId: 'feed-1',
      inserted: 2,
      isPrivate: false,
    });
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
    assert.strictEqual(
      saved?.items.every((item) => item.first_seen_at === now().toISOString()),
      true,
    );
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
    assert.strictEqual(
      items.every((item) => item.sort_at === item.published_at),
      true,
    );
  });

  it('reports a pasted feed URL as a feed input', async () => {
    const { store } = fakeStore();
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: SAMPLE_RSS, type: rss } });
    assert.partialDeepStrictEqual(await ingestUrl('https://blog.test/feed', { store, fetcher, now }), {
      result: 'discovered',
      inputKind: 'feed',
    });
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
    assert.strictEqual(
      items.every((item) => item.sort_at === now().toISOString()),
      true,
    );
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
    assert.deepStrictEqual(await ingestUrl('down.test', { store, fetcher, now }), {
      result: 'error',
      reason: 'timeout',
      detail: 'timeout',
    });
  });

  it('keeps the HTTP status in the detail', async () => {
    const { store } = fakeStore();
    assert.deepStrictEqual(await ingestUrl('gone.test', { store, fetcher: fixtureFetcher({}), now }), {
      result: 'error',
      reason: 'http',
      detail: 'HTTP 404',
    });
  });

  it('surfaces store failures as errors', async () => {
    const { store } = fakeStore();
    store.save = async () => {
      throw new Error('db down');
    };
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: SAMPLE_RSS, type: rss } });
    assert.deepStrictEqual(await ingestUrl('https://blog.test/feed', { store, fetcher, now }), {
      result: 'error',
      reason: 'failed',
      detail: 'db down',
    });
  });

  it('saves private URLs with ownerId and no aliases, and skips Substack /feed rewrite', async () => {
    const { store, saves, finds } = fakeStore();
    const url = 'https://news.substack.com/feed/private/secret123';
    const fetcher = fixtureFetcher({ [url]: { body: SAMPLE_RSS, type: rss } });
    const result = await ingestUrl(url, { store, fetcher, now, userId: 'u-1' });
    assert.deepStrictEqual(result, {
      result: 'discovered',
      inputKind: 'feed',
      feedId: 'feed-1',
      inserted: 2,
      isPrivate: true,
    });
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

describe('discover', () => {
  it('returns a direct feed without touching HTML discovery', async () => {
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: SAMPLE_RSS, type: rss } });
    const found = await discover('https://blog.test/feed', fetcher);
    assert.strictEqual(found.kind, 'feed');
    assert.deepStrictEqual(fetcher.calls, ['https://blog.test/feed']);
  });

  it('follows advertised alternates and skips comment and wp-json feeds', async () => {
    const fetcher = fixtureFetcher({
      'https://blog.test/': {
        body: `<!doctype html><html><head>
<title>WP Blog &#8211; Just another site</title>
<meta property="og:image" content="https://blog.test/wp-content/og.png">
<link rel="alternate" type="application/rss+xml" title="WP Blog &raquo; Feed" href="https://blog.test/feed/">
<link rel="alternate" type="application/rss+xml" title="WP Blog &raquo; Comments Feed" href="https://blog.test/comments/feed/">
<link rel="alternate" type="application/json" href="https://blog.test/wp-json/wp/v2/posts">
</head></html>`,
      },
      'https://blog.test/feed/': { body: SAMPLE_RSS, type: rss },
    });
    const found = await discover('https://blog.test/', fetcher);
    if (found.kind !== 'feed') throw new Error('expected a feed');
    assert.strictEqual(found.res.url, 'https://blog.test/feed/');
    assert.partialDeepStrictEqual(found.site, {
      ogImage: 'https://blog.test/wp-content/og.png',
      title: 'WP Blog – Just another site',
    });
    assert.deepStrictEqual(fetcher.calls, ['https://blog.test/', 'https://blog.test/feed/']);
  });

  it('falls back to probe paths in order when no alternate links exist', async () => {
    const fetcher = fixtureFetcher({
      'https://plain.test/': { body: '<html></html>' },
      'https://plain.test/feed.xml': { body: SAMPLE_RSS, type: rss },
    });
    const found = await discover('https://plain.test/', fetcher);
    if (found.kind !== 'feed') throw new Error('expected a feed');
    assert.strictEqual(found.res.url, 'https://plain.test/feed.xml');
    assert.deepStrictEqual(fetcher.calls, [
      'https://plain.test/',
      'https://plain.test/feed',
      'https://plain.test/rss',
      'https://plain.test/atom.xml',
      'https://plain.test/index.xml',
      'https://plain.test/feed.xml',
    ]);
  });

  it('reports no_feed when no alternate or probe parses', async () => {
    const fetcher = fixtureFetcher({ 'https://example.test/': { body: '<html></html>' } });
    assert.strictEqual((await discover('https://example.test/', fetcher)).kind, 'no_feed');
  });

  it('finds a YouTube channel feed from a handle page', async () => {
    const channel = 'UCHnyfMqiRRG1u-2MsSQLbXA';
    const feed = `https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`;
    const page = `<html><head><title>Veritasium - YouTube</title></head><body><script>var ytInitialData = {"metadata":{"channelMetadataRenderer":{"externalId":"${channel}"}}};</script></body></html>`;
    const fetcher = fixtureFetcher({
      'https://www.youtube.com/@veritasium': { body: page },
      [feed]: { body: SAMPLE_RSS, type: rss },
    });
    const found = await discover('https://www.youtube.com/@veritasium', fetcher);
    if (found.kind !== 'feed') throw new Error('expected a feed');
    assert.strictEqual(found.res.url, feed);
    assert.deepStrictEqual(fetcher.calls, ['https://www.youtube.com/@veritasium', feed]);
  });

  it('falls back to the canonical channel link on a YouTube page', async () => {
    const channel = 'UCHnyfMqiRRG1u-2MsSQLbXA';
    const feed = `https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`;
    const page = `<link rel="canonical" href="https://www.youtube.com/channel/${channel}">`;
    const fetcher = fixtureFetcher({
      'https://youtube.com/@x': { body: page },
      [feed]: { body: SAMPLE_RSS, type: rss },
    });
    assert.strictEqual((await discover('https://youtube.com/@x', fetcher)).kind, 'feed');
  });

  it('looks for a YouTube channel id only on YouTube', async () => {
    const page = `<script>{"externalId":"UCHnyfMqiRRG1u-2MsSQLbXA"}</script>`;
    const fetcher = fixtureFetcher({ 'https://example.test/': { body: page } });
    await discover('https://example.test/', fetcher);
    assert.ok(!fetcher.calls.some((call) => call.includes('youtube.com')));
  });

  it('skips soft-404 HTML candidates', async () => {
    const fetcher = fixtureFetcher({
      'https://soft.test/': {
        body: '<link rel="alternate" type="application/rss+xml" href="/feed"><link rel="alternate" type="application/rss+xml" href="/rss">',
      },
      'https://soft.test/feed': { body: '<html></html>' },
      'https://soft.test/rss': { body: SAMPLE_RSS, type: rss },
    });
    const found = await discover('https://soft.test/', fetcher);
    if (found.kind !== 'feed') throw new Error('expected a feed');
    assert.strictEqual(found.res.url, 'https://soft.test/rss');
  });

  it('parses a feed mislabeled as text/html before falling back to discovery', async () => {
    const fetcher = fixtureFetcher({
      'https://mislabeled.test/feed': { body: SAMPLE_RSS, type: 'text/html; charset=utf-8' },
    });
    const found = await discover('https://mislabeled.test/feed', fetcher);
    assert.strictEqual(found.kind, 'feed');
    assert.strictEqual(fetcher.calls.length, 1);
  });

  it('rethrows blocked errors instead of probing around them', async () => {
    const fetcher = fixtureFetcher({
      'https://blocked.test/': { body: '<link rel="alternate" type="application/rss+xml" href="/internal">' },
      'https://blocked.test/internal': { error: new FetchError('blocked', 'address') },
    });
    await assert.rejects(discover('https://blocked.test/', fetcher), { reason: 'blocked' });
  });

  it('keeps going after non-blocking candidate failures', async () => {
    const fetcher = fixtureFetcher({
      'https://flaky.test/': {
        body: '<link rel="alternate" type="application/rss+xml" href="/feed"><link rel="alternate" type="application/rss+xml" href="/rss">',
      },
      'https://flaky.test/feed': { error: new FetchError('timeout') },
      'https://flaky.test/rss': { body: SAMPLE_RSS, type: rss },
    });
    assert.strictEqual((await discover('https://flaky.test/', fetcher)).kind, 'feed');
  });

  it('caps the number of candidates', async () => {
    const links = Array.from(
      { length: 20 },
      (_, i) => `<link rel="alternate" type="application/rss+xml" href="/f${i}">`,
    ).join('');
    const fetcher = fixtureFetcher({ 'https://many.test/': { body: `<html><head>${links}</head></html>` } });
    assert.strictEqual((await discover('https://many.test/', fetcher)).kind, 'no_feed');
    assert.strictEqual(fetcher.calls.length, 1 + MAX_CANDIDATES);
  });

  it('treats a non-feed non-HTML response as no_feed without HTML discovery', async () => {
    const fetcher = fixtureFetcher({
      'https://json.test/': { body: '{"hello":"world"}', type: 'application/json' },
      'https://text.test/': {
        body: '<link rel="alternate" type="application/rss+xml" href="/feed">',
        type: 'text/plain',
      },
      'https://text.test/feed': { body: SAMPLE_RSS, type: rss },
    });
    assert.strictEqual((await discover('https://json.test/', fetcher)).kind, 'no_feed');
    assert.strictEqual((await discover('https://text.test/', fetcher)).kind, 'no_feed');
    assert.deepStrictEqual(fetcher.calls, ['https://json.test/', 'https://text.test/']);
  });
});

describe('readHtmlHead', () => {
  const base = 'https://example.com/blog/';

  it('finds RSS, Atom and JSON alternates in order and resolves relative hrefs', () => {
    const html = `<head>
      <link rel="alternate" type="application/rss+xml" href="/rss">
      <link rel="alternate" type="application/atom+xml" href="atom.xml">
      <link rel="alternate" type="application/feed+json" href="https://example.com/feed.json">
    </head>`;
    assert.deepStrictEqual(readHtmlHead(html, base).feeds, [
      'https://example.com/rss',
      'https://example.com/blog/atom.xml',
      'https://example.com/feed.json',
    ]);
  });
  it('skips comment feeds, wp-json and duplicates', () => {
    const html = `
      <link rel="alternate" type="application/rss+xml" href="/feed">
      <link rel="alternate" type="application/rss+xml" href="/feed">
      <link rel="alternate" type="application/rss+xml" href="/comments/feed/">
      <link rel="alternate" type="application/json" href="/wp-json/wp/v2/posts">`;
    assert.deepStrictEqual(readHtmlHead(html, base).feeds, ['https://example.com/feed']);
  });
  it('matches attribute names and values in any case', () => {
    const html = '<LINK REL="Alternate Home" TYPE="Application/RSS+XML" HREF="/feed">';
    assert.deepStrictEqual(readHtmlHead(html, base).feeds, ['https://example.com/feed']);
  });
  it('prefers og:image over twitter:image and falls back to it', () => {
    const both = '<meta name="twitter:image" content="/t.png"><meta property="og:image" content="/o.png">';
    assert.strictEqual(readHtmlHead(both, base).ogImage, 'https://example.com/o.png');
    assert.strictEqual(
      readHtmlHead('<meta name="twitter:image" content="/t.png">', base).ogImage,
      'https://example.com/t.png',
    );
    const unusable = '<meta property="og:image" content=""><meta name="twitter:image" content="/t.png">';
    assert.strictEqual(readHtmlHead(unusable, base).ogImage, 'https://example.com/t.png');
  });
  it('decodes entities in the title', () => {
    assert.strictEqual(readHtmlHead('<title> Ben &amp; Jerry&#8217;s </title>', base).title, 'Ben & Jerry’s');
  });
  it('still works on a page longer than the head cap', () => {
    const html = `<link rel="alternate" type="application/rss+xml" href="/feed">${'x'.repeat(600_000)}`;
    assert.deepStrictEqual(readHtmlHead(html, base).feeds, ['https://example.com/feed']);
  });
});

const CHANNEL = 'UCHnyfMqiRRG1u-2MsSQLbXA';
const channelFeed = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`;

describe('directFeedUrl', () => {
  for (const [input, expected] of [
    [`https://www.youtube.com/channel/${CHANNEL}`, channelFeed],
    [`https://m.youtube.com/channel/${CHANNEL}/videos`, channelFeed],
    ['https://www.youtube.com/playlist?list=PL123', 'https://www.youtube.com/feeds/videos.xml?playlist_id=PL123'],
    ['https://www.reddit.com/r/programming/', 'https://www.reddit.com/r/programming/.rss'],
    ['https://old.reddit.com/r/technology/top', 'https://www.reddit.com/r/technology/.rss'],
    ['https://reddit.com/user/spez', 'https://www.reddit.com/user/spez/.rss'],
    ['https://astralcodexten.substack.com/p/some-post', 'https://astralcodexten.substack.com/feed'],
    ['https://substack.com/@someone', 'https://someone.substack.com/feed'],
  ] as const) {
    it(`${input} → ${expected}`, () => assert.strictEqual(directFeedUrl(input), expected));
  }

  for (const input of [
    'https://www.youtube.com/@veritasium',
    'https://www.youtube.com/playlist?list=PL123%26channel_id=injected',
    'https://www.reddit.com/r/programming/.rss',
    'https://www.reddit.com/',
    'https://example.com/channel/abc',
    'https://substack.com/',
    'not a url',
    '',
  ]) {
    it(`leaves ${input} alone`, () => assert.strictEqual(directFeedUrl(input), null));
  }
});
