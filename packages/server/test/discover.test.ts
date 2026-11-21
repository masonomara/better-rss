import { describe, expect, it } from 'vitest';
import { MAX_CANDIDATES, discover } from '@better-rss/server/discover.ts';
import { FetchError } from '@better-rss/server/safe-fetch.ts';
import { fixture, fixtureFetcher } from './support.ts';

const rss = 'application/rss+xml';

describe('discover', () => {
  it('returns a direct feed without touching HTML discovery', async () => {
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss } });
    const found = await discover('https://blog.test/feed', fetcher);
    expect(found.kind).toBe('feed');
    expect(fetcher.calls).toEqual(['https://blog.test/feed']);
  });

  it('follows advertised alternates and skips comment and wp-json feeds', async () => {
    const fetcher = fixtureFetcher({
      'https://blog.test/': { body: fixture('pages/wordpress.html') },
      'https://blog.test/feed/': { body: fixture('cases/nyt-pipes.xml'), type: rss },
    });
    const found = await discover('https://blog.test/', fetcher);
    if (found.kind !== 'feed') throw new Error('expected a feed');
    expect(found.res.url).toBe('https://blog.test/feed/');
    expect(found.site).toMatchObject({ ogImage: 'https://blog.test/wp-content/og.png', title: 'WP Blog – Just another site' });
    expect(fetcher.calls).toEqual(['https://blog.test/', 'https://blog.test/feed/']);
  });

  it('falls back to probe paths in order', async () => {
    const fetcher = fixtureFetcher({
      'https://plain.test/': { body: fixture('pages/no-alternate.html') },
      'https://plain.test/feed.xml': { body: fixture('cases/atom-xhtml.xml'), type: 'application/atom+xml' },
    });
    const found = await discover('https://plain.test/', fetcher);
    expect(found.kind).toBe('feed');
    expect(fetcher.calls).toEqual([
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
    expect((await discover('https://example.test/', fetcher)).kind).toBe('no_feed');
  });

  it('skips soft-404 HTML candidates', async () => {
    const fetcher = fixtureFetcher({
      'https://soft.test/': { body: fixture('pages/no-alternate.html') },
      'https://soft.test/feed': { body: fixture('pages/no-feed.html') },
      'https://soft.test/rss': { body: fixture('cases/nyt-pipes.xml'), type: rss },
    });
    const found = await discover('https://soft.test/', fetcher);
    if (found.kind !== 'feed') throw new Error('expected a feed');
    expect(found.res.url).toBe('https://soft.test/rss');
  });

  it('parses a feed mislabeled as text/html before falling back to discovery', async () => {
    const fetcher = fixtureFetcher({ 'https://mislabeled.test/feed': { body: fixture('cases/mislabeled.xml'), type: 'text/html; charset=utf-8' } });
    const found = await discover('https://mislabeled.test/feed', fetcher);
    expect(found.kind).toBe('feed');
    expect(fetcher.calls).toHaveLength(1);
  });

  it('returns not_modified on 304', async () => {
    const fetcher = fixtureFetcher({ 'https://blog.test/feed': { body: fixture('cases/nyt-pipes.xml'), type: rss, etag: '"v1"' } });
    const found = await discover('https://blog.test/feed', fetcher, { etag: '"v1"' });
    expect(found.kind).toBe('not_modified');
    expect(fetcher.validators[0]).toEqual({ etag: '"v1"' });
  });

  it('rethrows blocked errors instead of probing around them', async () => {
    const fetcher = fixtureFetcher({
      'https://blocked.test/': { body: '<link rel="alternate" type="application/rss+xml" href="/internal">' },
      'https://blocked.test/internal': { error: new FetchError('blocked', 'address') },
    });
    await expect(discover('https://blocked.test/', fetcher)).rejects.toMatchObject({ reason: 'blocked' });
  });

  it('keeps going after non-blocking candidate failures', async () => {
    const fetcher = fixtureFetcher({
      'https://flaky.test/': { body: fixture('pages/no-alternate.html') },
      'https://flaky.test/feed': { error: new FetchError('timeout') },
      'https://flaky.test/rss': { body: fixture('cases/nyt-pipes.xml'), type: rss },
    });
    expect((await discover('https://flaky.test/', fetcher)).kind).toBe('feed');
  });

  it('caps the number of candidates', async () => {
    const links = Array.from({ length: 20 }, (_, i) => `<link rel="alternate" type="application/rss+xml" href="/f${i}">`).join('');
    const fetcher = fixtureFetcher({ 'https://many.test/': { body: `<html><head>${links}</head></html>` } });
    expect((await discover('https://many.test/', fetcher)).kind).toBe('no_feed');
    expect(fetcher.calls).toHaveLength(1 + MAX_CANDIDATES);
  });

  it('treats a non-feed non-HTML response as no_feed', async () => {
    const fetcher = fixtureFetcher({ 'https://json.test/': { body: '{"hello":"world"}', type: 'application/json' } });
    expect((await discover('https://json.test/', fetcher)).kind).toBe('no_feed');
  });
});
