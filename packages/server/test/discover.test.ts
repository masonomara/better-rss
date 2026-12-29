import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_CANDIDATES, discover } from '@better-rss/server/discover.ts';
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
      'https://blog.test/': { body: fixture('pages/wordpress.html') },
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
      'https://plain.test/': { body: fixture('pages/no-alternate.html') },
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
    const fetcher = fixtureFetcher({ 'https://example.test/': { body: fixture('pages/no-feed.html') } });
    assert.strictEqual((await discover('https://example.test/', fetcher)).kind, 'no_feed');
  });

  it('skips soft-404 HTML candidates', async () => {
    const fetcher = fixtureFetcher({
      'https://soft.test/': { body: fixture('pages/no-alternate.html') },
      'https://soft.test/feed': { body: fixture('pages/no-feed.html') },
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
      'https://flaky.test/': { body: fixture('pages/no-alternate.html') },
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
