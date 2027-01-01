import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_OPML_FEEDS, readOpml, writeOpml } from '../src/lib/opml-format.ts';

describe('opml security invariants', () => {
  it('drops non-web URLs in readOpml', () => {
    const xml = `<opml version="2.0"><head><title>t</title></head><body>
      <outline text="a" xmlUrl="feed://a.test/rss"/>
      <outline text="b" xmlUrl="javascript:alert(1)"/>
      <outline text="c" xmlUrl="https://c.test/rss"/>
    </body></opml>`;
    assert.deepStrictEqual(
      readOpml(xml).map((f) => f.url),
      ['https://c.test/rss'],
    );
  });

  it(`caps OPML imports at ${MAX_OPML_FEEDS} feeds`, () => {
    const outlines = Array.from(
      { length: MAX_OPML_FEEDS + 5 },
      (_, i) => `<outline text="f" xmlUrl="https://f${i}.test/"/>`,
    ).join('');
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
