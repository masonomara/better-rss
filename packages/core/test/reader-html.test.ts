import { describe, expect, it } from 'vitest';
import { readerHtml, type ReaderDoc, type ReaderStyle } from '../src/reader-html.ts';

const style: ReaderStyle = {
  background: '#fff',
  text: '#111',
  secondary: '#666',
  link: '#d9480f',
  titleFont: 'Georgia, serif',
  bodyFont: 'system-ui',
  size: 17,
};

const doc = (overrides: Partial<ReaderDoc> = {}): ReaderDoc => ({
  title: 'Hello',
  publication: 'Pub',
  author: 'Ann',
  date: '1/2/2026',
  url: 'https://pub.test/a?x=1&y=2',
  html: '<p>Body</p>',
  ...overrides,
});

describe('readerHtml', () => {
  it('places the article body', () => expect(readerHtml(doc(), style)).toContain('<article><p>Body</p></article>'));
  it('links the byline to the source, escaped', () => {
    expect(readerHtml(doc(), style)).toContain('<a class="source" href="https://pub.test/a?x=1&amp;y=2">Pub · Ann · 1/2/2026</a>');
  });
  it('omits the link when there is no url', () => {
    const html = readerHtml(doc({ url: null }), style);
    expect(html).toContain('<span class="source">Pub · Ann · 1/2/2026</span>');
    expect(html).not.toContain('class="source" href');
  });
  it('skips empty byline parts', () => expect(readerHtml(doc({ author: null, date: null }), style)).toContain('>Pub</a>'));
  it('ships a content security policy that blocks scripts', () => {
    const html = readerHtml(doc(), style);
    expect(html).toContain('Content-Security-Policy');
    expect(html).toContain("default-src 'none'");
  });
  it('escapes a hostile title', () => {
    const html = readerHtml(doc({ title: '<script>alert(1)</script>', publication: '"><img src=x onerror=1>' }), style);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
  });
});
