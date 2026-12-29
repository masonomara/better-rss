import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { absoluteUrl, hostLabel, looksLikeUrl, normalizeUrl } from '@better-rss/core/url.ts';

describe('normalizeUrl', () => {
  for (const [input, expected] of [
    ['Example.COM/blog/', 'https://example.com/blog'],
    ['feed://example.com/rss', 'https://example.com/rss'],
    ['feed:https://example.com/rss', 'https://example.com/rss'],
    ['feeds://example.com/rss', 'https://example.com/rss'],
    ['feeds:https://example.com/rss', 'https://example.com/rss'],
    ['feeds.example.com/rss', 'https://feeds.example.com/rss'],
    ['https://example.com/post?utm_source=x&id=7#top', 'https://example.com/post?id=7'],
    ['https://example.com/?utm_source=x&fbclid=y', 'https://example.com/'],
    ['http://example.com:80/', 'http://example.com/'],
    ['  https://example.com/a  ', 'https://example.com/a'],
    ['//example.com/a', 'https://example.com/a'],
    ['https://user:pw@example.com/a', 'https://example.com/a'],
    ['https://bücher.example/feed', 'https://xn--bcher-kva.example/feed'],
    ['https://[2606:4700::1111]/feed', 'https://[2606:4700::1111]/feed'],
    ['javascript:alert(1)', null],
    ['ftp://example.com/x', null],
    ['not a url', null],
    ['localhostish', null],
    ['', null],
  ] as const) {
    it(`${input} -> ${expected}`, () => {
    assert.strictEqual(normalizeUrl(input), expected);
  });
  }
});

describe('hostLabel', () => {
  it('returns the registrable label without www, subdomains or suffix', () => {
    assert.strictEqual(hostLabel('https://www.newyorktimes.com/x'), 'newyorktimes');
    assert.strictEqual(hostLabel('http://online.wsj.com/page'), 'wsj');
    assert.strictEqual(hostLabel('https://news.bbc.co.uk/'), 'bbc');
    assert.strictEqual(hostLabel('https://localhost/'), 'localhost');
    assert.strictEqual(hostLabel('not a url'), '');
  });
});

describe('absoluteUrl', () => {
  it('resolves relative references and rejects non-http schemes', () => {
    assert.strictEqual(absoluteUrl('/a.png', 'https://example.com/post/1'), 'https://example.com/a.png');
    assert.strictEqual(absoluteUrl('javascript:alert(1)', 'https://example.com'), null);
    assert.strictEqual(absoluteUrl(undefined, 'https://example.com'), null);
  });
});

describe('looksLikeUrl', () => {
  for (const input of ['theverge.com', 'https://x.dev/feed', 'feed:https://a.b/rss', 'feeds://example.com/rss', 'youtube.com/@mkbhd', 'node.js', '  example.org/feed  ']) {
    it(`accepts ${input}`, () => {
      assert.strictEqual(looksLikeUrl(input), true);
    });
  }

  for (const input of ['', '   ', 'The Verge', 'verge', 'science news', 'localhost', '3.14', 'mailto:a@b.com', 'foo:bar', 'a b.com']) {
    it(`rejects ${JSON.stringify(input)}`, () => {
      assert.strictEqual(looksLikeUrl(input), false);
    });
  }
});
