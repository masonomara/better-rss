import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_OPML_FEEDS, readOpml, writeOpml } from '../src/lib/opml.ts';
import { readerHtml, type ReaderDoc, type ReaderStyle } from '../src/lib/reader-html.ts';
import { isPrivateFeedUrl } from '../src/lib/url.ts';

const style: ReaderStyle = {
  background: '#fff', text: '#111', secondary: '#666', link: '#d9480f',
  titleFont: 'Georgia, serif', bodyFont: 'system-ui',
  size: 17, lineHeight: 1.75, letterSpacingEm: 0, wordSpacingEm: 0, marginPx: 20, bold: false, justify: false,
};

const baseDoc: ReaderDoc = {
  title: 'Hello', publication: 'Pub', author: 'Ann', date: '1/2/2026',
  url: 'https://pub.test/a?x=1&y=2', html: '<p>Body</p>', image: null,
};

describe('opml security invariants', () => {
  it('drops non-web URLs in readOpml', () => {
    const xml = `<opml version="2.0"><head><title>t</title></head><body>
      <outline text="a" xmlUrl="feed://a.test/rss"/>
      <outline text="b" xmlUrl="javascript:alert(1)"/>
      <outline text="c" xmlUrl="https://c.test/rss"/>
    </body></opml>`;
    assert.deepStrictEqual(readOpml(xml).map((f) => f.url), ['https://c.test/rss']);
  });

  it(`caps OPML imports at ${MAX_OPML_FEEDS} feeds`, () => {
    const outlines = Array.from({ length: MAX_OPML_FEEDS + 5 }, (_, i) => `<outline text="f" xmlUrl="https://f${i}.test/"/>`).join('');
    const xml = `<opml version="2.0"><head><title>t</title></head><body>${outlines}</body></opml>`;
    assert.strictEqual(readOpml(xml).length, MAX_OPML_FEEDS);
  });

  it('escapes XML attributes in writeOpml and round-trips safely', () => {
    const feed = {
      title: 'News & "Tech" <script>',
      url: 'https://a.test/feed?a=1&b="2"',
      site_url: 'https://a.test/?x=<y>&z="w"',
      tags: ['A & "B" <tag>'],
    };
    const xml = writeOpml([feed], new Date('2026-12-29T00:00:00Z'));
    assert.ok(!xml.includes('<script>'));
    assert.ok(!xml.includes('<tag>'));
    assert.ok(xml.includes('News &amp; &quot;Tech&quot; &lt;script&gt;'));
    assert.ok(xml.includes('A &amp; &quot;B&quot; &lt;tag&gt;'));
    assert.deepStrictEqual(readOpml(xml), [{ url: feed.url, title: feed.title, group: feed.tags[0] }]);
  });
});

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

describe('mobile isPrivateFeedUrl', () => {
  it('flags unambiguous private feed URLs and allows public feeds', () => {
    assert.strictEqual(isPrivateFeedUrl('https://news.substack.com/feed/private/secret123'), true);
    assert.strictEqual(isPrivateFeedUrl('feed://example.com/rss?token=abc'), true);
    assert.strictEqual(isPrivateFeedUrl('https://www.patreon.com/rss/creator?auth=xyz'), true);
    assert.strictEqual(isPrivateFeedUrl('https://www.theverge.com'), false);
    assert.strictEqual(isPrivateFeedUrl('https://daringfireball.net/feeds/main'), false);
  });
});
