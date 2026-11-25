import { describe, expect, it } from 'vitest';
import { absoluteUrl, hostLabel, normalizeUrl } from '@better-rss/core/url.ts';

describe('normalizeUrl', () => {
  it.each([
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
  ])('%s -> %s', (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });
});

describe('hostLabel', () => {
  it('returns the registrable label without www, subdomains or suffix', () => {
    expect(hostLabel('https://www.newyorktimes.com/x')).toBe('newyorktimes');
    expect(hostLabel('http://online.wsj.com/page')).toBe('wsj');
    expect(hostLabel('https://news.bbc.co.uk/')).toBe('bbc');
    expect(hostLabel('https://localhost/')).toBe('localhost');
    expect(hostLabel('not a url')).toBe('');
  });
});

describe('absoluteUrl', () => {
  it('resolves relative references and rejects non-http schemes', () => {
    expect(absoluteUrl('/a.png', 'https://example.com/post/1')).toBe('https://example.com/a.png');
    expect(absoluteUrl('javascript:alert(1)', 'https://example.com')).toBeNull();
    expect(absoluteUrl(undefined, 'https://example.com')).toBeNull();
  });
});
