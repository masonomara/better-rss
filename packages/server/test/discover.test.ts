import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { directFeedUrl, discover, FEED_PROBES, MAX_CANDIDATES, pageFeedCandidates, readHtmlHead } from '@better-rss/server/discover.ts';
import { FetchError } from '@better-rss/server/safe-fetch.ts';
import { fixture, fixtureFetcher } from './support.ts';

const rss = 'application/rss+xml';

describe('discover', () => {
  it('returns a direct feed without touching HTML discovery', async () => {
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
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
      'https://blog.test/feed/': { body: fixture('cases/nyt-pipes.xml'), type: rss },
    });
    const found = await discover('https://blog.test/', fetcher);
    if (found.kind !== 'feed') throw new Error('expected a feed');
    assert.strictEqual(found.res.url, 'https://blog.test/feed/');
    assert.partialDeepStrictEqual(found.site, { ogImage: 'https://blog.test/wp-content/og.png', title: 'WP Blog – Just another site' });
    assert.deepStrictEqual(fetcher.calls, ['https://blog.test/', 'https://blog.test/feed/']);
  });

  it('falls back to probe paths in order', async () => {
    const fetcher = fixtureFetcher({
      'https://plain.test/': { body: '<html></html>' },
      'https://plain.test/feed.xml': { body: fixture('cases/atom-xhtml.xml'), type: 'application/atom+xml' },
    });
    const found = await discover('https://plain.test/', fetcher);
    assert.strictEqual(found.kind, 'feed');
    assert.deepStrictEqual(fetcher.calls, [
      'https://plain.test/',
      'https://plain.test/feed',
      'https://plain.test/rss',
      'https://plain.test/atom.xml',
      'https://plain.test/index.xml',
      'https://plain.test/feed.xml',
    ]);
  });

  it('reports no_feed when nothing parses', async () => {
    const fetcher = fixtureFetcher({ 'https://example.test/': { body: '<html></html>' } });
    assert.strictEqual((await discover('https://example.test/', fetcher)).kind, 'no_feed');
  });

  it('skips soft-404 HTML candidates', async () => {
    const fetcher = fixtureFetcher({
      'https://soft.test/': { body: '<html></html>' },
      'https://soft.test/feed': { body: '<html></html>' },
      'https://soft.test/rss': { body: fixture('cases/nyt-pipes.xml'), type: rss },
    });
    const found = await discover('https://soft.test/', fetcher);
    if (found.kind !== 'feed') throw new Error('expected a feed');
    assert.strictEqual(found.res.url, 'https://soft.test/rss');
  });

  it('parses a feed mislabeled as text/html before falling back to discovery', async () => {
    const fetcher = fixtureFetcher({ 'https://mislabeled.test/feed': { body: fixture('cases/mislabeled.xml'), type: 'text/html; charset=utf-8' } });
    const found = await discover('https://mislabeled.test/feed', fetcher);
    assert.strictEqual(found.kind, 'feed');
    assert.strictEqual(fetcher.calls.length, 1);
  });

  it('returns not_modified on 304', async () => {
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss, etag: '"v1"' } });
    const found = await discover('https://blog.test/feed', fetcher, { etag: '"v1"' });
    assert.strictEqual(found.kind, 'not_modified');
    assert.deepStrictEqual(fetcher.validators[0], { etag: '"v1"' });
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
      'https://flaky.test/': { body: '<html></html>' },
      'https://flaky.test/feed': { error: new FetchError('timeout') },
      'https://flaky.test/rss': { body: fixture('cases/nyt-pipes.xml'), type: rss },
    });
    assert.strictEqual((await discover('https://flaky.test/', fetcher)).kind, 'feed');
  });

  it('caps the number of candidates', async () => {
    const links = Array.from({ length: 20 }, (_, i) => `<link rel="alternate" type="application/rss+xml" href="/f${i}">`).join('');
    const fetcher = fixtureFetcher({ 'https://many.test/': { body: `<html><head>${links}</head></html>` } });
    assert.strictEqual((await discover('https://many.test/', fetcher)).kind, 'no_feed');
    assert.strictEqual(fetcher.calls.length, 1 + MAX_CANDIDATES);
  });

  it('treats a non-feed non-HTML response as no_feed', async () => {
    const fetcher = fixtureFetcher({ 'https://json.test/': { body: '{"hello":"world"}', type: 'application/json' } });
    assert.strictEqual((await discover('https://json.test/', fetcher)).kind, 'no_feed');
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
  it('prefers og:image over twitter:image and falls back to it', () => {
    const both = '<meta name="twitter:image" content="/t.png"><meta property="og:image" content="/o.png">';
    assert.strictEqual(readHtmlHead(both, base).ogImage, 'https://example.com/o.png');
    assert.strictEqual(readHtmlHead('<meta name="twitter:image" content="/t.png">', base).ogImage, 'https://example.com/t.png');
  });
  it('decodes entities in the title', () => {
    assert.strictEqual(readHtmlHead('<title> Ben &amp; Jerry&#8217;s </title>', base).title, 'Ben & Jerry’s');
  });
  it('still works on a page longer than the head cap', () => {
    const html = `<link rel="alternate" type="application/rss+xml" href="/feed">${'x'.repeat(600_000)}`;
    assert.deepStrictEqual(readHtmlHead(html, base).feeds, ['https://example.com/feed']);
  });
  it('exposes probe paths', () => {
    assert.ok(FEED_PROBES.includes('/feed'));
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

describe('pageFeedCandidates', () => {
  const page = `<!doctype html><html><head><link rel="canonical" href="https://www.youtube.com/channel/${CHANNEL}"><title>Veritasium - YouTube</title></head><body><script>var ytInitialData = {"metadata":{"channelMetadataRenderer":{"title":"Veritasium","externalId":"${CHANNEL}"}}};</script></body></html>`;

  it('finds the channel feed on a handle page', () => {
    assert.deepStrictEqual(pageFeedCandidates('https://www.youtube.com/@veritasium', page), [channelFeed]);
  });
  it('falls back to the canonical link', () => {
    const html = `<link rel="canonical" href="https://www.youtube.com/channel/${CHANNEL}">`;
    assert.deepStrictEqual(pageFeedCandidates('https://youtube.com/@x', html), [channelFeed]);
  });
  it('ignores other sites and pages without an id', () => {
    assert.deepStrictEqual(pageFeedCandidates('https://example.com/', page), []);
    assert.deepStrictEqual(pageFeedCandidates('https://www.youtube.com/@x', '<html></html>'), []);
  });
});
