import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type ReaderDoc, type ReaderStyle, readerHtml } from '../src/lib/reader-html.ts';

const style: ReaderStyle = {
  background: '#fff',
  text: '#111',
  secondary: '#666',
  link: '#d9480f',
  titleFont: 'Georgia, serif',
  bodyFont: 'system-ui',
  size: 17,
  lineHeight: 1.75,
  letterSpacingEm: 0,
  wordSpacingEm: 0,
  marginPx: 20,
  bold: false,
  justify: false,
};

const baseDoc: ReaderDoc = {
  title: 'Hello',
  publication: 'Pub',
  author: 'Ann',
  date: '1/2/2026',
  url: 'https://pub.test/a?x=1&y=2',
  html: '<p>Body</p>',
  image: null,
};

describe('readerHtml security invariants', () => {
  it('ships a content security policy that blocks scripts', () => {
    const html = readerHtml(baseDoc, style);
    assert.ok(html.includes('Content-Security-Policy'));
    assert.ok(html.includes("default-src 'none'"));
  });

  it('escapes hostile metadata, URLs, and lead image src', () => {
    const html = readerHtml(
      {
        ...baseDoc,
        title: '<script>alert(1)</script>',
        publication: '"><img src=x onerror=1>',
        author: '<b>Ann</b>',
        url: 'https://pub.test/a?x=1&y="><script>',
        image: { src: 'https://pub.test/i.jpg" onerror="alert(1)', original: 'https://pub.test/i.jpg' },
      },
      style,
    );
    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<img src=x'));
    assert.ok(!html.includes('<b>Ann</b>'));
    assert.ok(!html.includes('onerror="alert(1)'));
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(html.includes('href="https://pub.test/a?x=1&amp;y=&quot;&gt;&lt;script&gt;"'));
  });
});

describe('readerHtml spacing', () => {
  it('emits letter and word spacing only when set', () => {
    const html = readerHtml(baseDoc, style);
    assert.ok(!html.includes('letter-spacing:'));
    assert.ok(!html.includes('word-spacing:'));

    const custom = readerHtml(baseDoc, { ...style, letterSpacingEm: 0.04, wordSpacingEm: 0.1 });
    assert.ok(custom.includes('letter-spacing: 0.04em;'));
    assert.ok(custom.includes('word-spacing: 0.1em;'));
  });
});
