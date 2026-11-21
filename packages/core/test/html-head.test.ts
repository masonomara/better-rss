import { describe, expect, it } from 'vitest';
import { FEED_PROBES, readHtmlHead } from '@better-rss/core/html-head.ts';

const base = 'https://example.com/blog/';

describe('readHtmlHead', () => {
  it('finds RSS, Atom and JSON alternates in order and resolves relative hrefs', () => {
    const html = `<head>
      <link rel="alternate" type="application/rss+xml" href="/rss">
      <link rel="alternate" type="application/atom+xml" href="atom.xml">
      <link rel="alternate" type="application/feed+json" href="https://example.com/feed.json">
    </head>`;
    expect(readHtmlHead(html, base).feeds).toEqual([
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
    expect(readHtmlHead(html, base).feeds).toEqual(['https://example.com/feed']);
  });
  it('prefers og:image over twitter:image and falls back to it', () => {
    const both = '<meta name="twitter:image" content="/t.png"><meta property="og:image" content="/o.png">';
    expect(readHtmlHead(both, base).ogImage).toBe('https://example.com/o.png');
    expect(readHtmlHead('<meta name="twitter:image" content="/t.png">', base).ogImage).toBe('https://example.com/t.png');
  });
  it('decodes entities in the title', () => {
    expect(readHtmlHead('<title> Ben &amp; Jerry&#8217;s </title>', base).title).toBe('Ben & Jerry’s');
  });
  it('still works on a page longer than the head cap', () => {
    const html = `<link rel="alternate" type="application/rss+xml" href="/feed">${'x'.repeat(600_000)}`;
    expect(readHtmlHead(html, base).feeds).toEqual(['https://example.com/feed']);
  });
  it('exposes probe paths', () => {
    expect(FEED_PROBES).toContain('/feed');
  });
});
