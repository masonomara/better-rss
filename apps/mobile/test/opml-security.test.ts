import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_OPML_FEEDS, readOpml } from '../src/lib/opml.ts';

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
});
