import { describe, expect, it } from 'vitest';
import { readerDate, readerHtml, type ReaderDoc, type ReaderStyle } from '../src/reader-html.ts';

const style: ReaderStyle = {
  background: '#fff',
  text: '#111',
  secondary: '#666',
  link: '#d9480f',
  titleFont: 'Georgia, serif',
  bodyFont: 'system-ui',
  size: 17,
  lineHeight: 1.75,
  letterSpacingEm: 0.02,
  wordSpacingEm: 0,
  marginPx: 20,
  bold: false,
  justify: false,
};

const doc = (overrides: Partial<ReaderDoc> = {}): ReaderDoc => ({
  title: 'Hello',
  publication: 'Pub',
  author: 'Ann',
  date: '1/2/2026',
  url: 'https://pub.test/a?x=1&y=2',
  html: '<p>Body</p>',
  image: null,
  ...overrides,
});

describe('readerHtml', () => {
  it('applies Books layout options: margins, word spacing, bold text and justification', () => {
    const html = readerHtml(doc(), { ...style, marginPx: 48, wordSpacingEm: 0.3, bold: true, justify: true });
    expect(html).toContain('padding: 24px 48px 64px');
    expect(html).toContain('word-spacing: 0.3em');
    expect(html).toContain('font-weight: 600');
    expect(html).toContain('text-align: justify');
  });
  it('leaves text ragged and regular by default', () => {
    const html = readerHtml(doc(), style);
    expect(html).toContain('padding: 24px 20px 64px');
    expect(html).toContain('text-align: start');
    expect(html).toContain('font-weight: 400');
  });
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

describe('readerHtml style and lead image', () => {
  it('applies line height and letter spacing', () => {
    const html = readerHtml(doc(), style);
    expect(html).toContain('17px/1.75 system-ui');
    expect(html).toContain('letter-spacing: 0.02em');
  });

  it('shows the lead image above the article', () => {
    const html = readerHtml(doc({ image: { src: 'data:image/png;base64,AAAA', original: 'https://pub.test/lead.jpg' } }), style);
    expect(html).toContain('<img class="lead" alt="" src="data:image/png;base64,AAAA">');
  });

  it('skips the lead image when the article already has it', () => {
    const image = { src: 'https://pub.test/lead.jpg', original: 'https://pub.test/lead.jpg' };
    const html = readerHtml(doc({ image, html: '<p><img src="https://pub.test/lead.jpg"></p>' }), style);
    expect(html).not.toContain('class="lead"');
  });
});

describe('readerDate', () => {
  const format = (date: Date) => date.toISOString().slice(0, 10);
  const seen = new Date('2026-12-01T10:00:00Z');

  it('shows the publisher date', () => expect(readerDate(new Date('2026-12-01T09:00:00Z'), seen, format)).toBe('2026-12-01'));
  it('labels a date pushed forward after we saw the item', () => {
    expect(readerDate(new Date('2026-12-03T12:00:00Z'), seen, format)).toBe('Updated 2026-12-03');
  });
  it('allows an hour of clock skew', () => expect(readerDate(new Date('2026-12-01T10:30:00Z'), seen, format)).toBe('2026-12-01'));
  it('returns null without a date', () => expect(readerDate(null, seen, format)).toBeNull());
});
