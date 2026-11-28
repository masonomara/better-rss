import { describe, expect, it } from 'vitest';
import { MAX_OPML_FEEDS, readOpml, writeOpml } from '../src/opml.ts';

const opml = `<?xml version="1.0"?>
<opml version="2.0"><head><title>Test</title></head><body>
  <outline text="Starter" title="Starter">
    <outline type="rss" text="Alpha text" title="Alpha" xmlUrl="https://a.test/feed"/>
    <outline text="Nested">
      <outline type="rss" text="Beta" xmlUrl="https://b.test/feed"/>
    </outline>
  </outline>
  <outline type="rss" text="Loose" xmlUrl="https://c.test/feed"/>
  <outline text="Empty folder"/>
</body></opml>`;

describe('readOpml', () => {
  const feeds = readOpml(opml);

  it('reads every outline with an xmlUrl', () => expect(feeds.map((feed) => feed.url)).toEqual(['https://a.test/feed', 'https://b.test/feed', 'https://c.test/feed']));
  it('prefers title over text', () => expect(feeds[0]?.title).toBe('Alpha'));
  it('falls back to text', () => expect(feeds[1]?.title).toBe('Beta'));
  it('reports the nearest folder as the group', () => expect(feeds.map((feed) => feed.group)).toEqual(['Starter', 'Nested', null]));
  it('returns nothing for a body with no feeds', () => {
    expect(readOpml('<opml version="2.0"><head><title>t</title></head><body><outline text="x"/></body></opml>')).toEqual([]);
  });
});

describe('writeOpml', () => {
  const now = new Date('2026-12-01T00:00:00Z');

  it('round-trips URLs and first tags', () => {
    const feeds = [
      { title: 'A & B', url: 'https://a.test/feed?x=1&y=2', site_url: 'https://a.test', tags: ['Tech', 'Apple'] },
      { title: 'C', url: 'https://c.test/feed', site_url: null, tags: [] },
    ];
    const back = readOpml(writeOpml(feeds, now));
    expect(back).toEqual([
      { url: 'https://a.test/feed?x=1&y=2', title: 'A & B', group: 'Apple' },
      { url: 'https://c.test/feed', title: 'C', group: null },
    ]);
  });
});

describe('readOpml limits', () => {
  it('drops non-web URLs', () => {
    const xml = `<opml version="2.0"><head><title>t</title></head><body>
      <outline text="a" xmlUrl="feed://a.test/rss"/><outline text="b" xmlUrl="javascript:alert(1)"/>
      <outline text="c" xmlUrl="https://c.test/rss"/></body></opml>`;
    expect(readOpml(xml).map((feed) => feed.url)).toEqual(['https://c.test/rss']);
  });

  it(`caps at ${MAX_OPML_FEEDS} feeds`, () => {
    const outlines = Array.from({ length: MAX_OPML_FEEDS + 5 }, (_, i) => `<outline text="f" xmlUrl="https://f${i}.test/"/>`).join('');
    const xml = `<opml version="2.0"><head><title>t</title></head><body>${outlines}</body></opml>`;
    expect(readOpml(xml)).toHaveLength(MAX_OPML_FEEDS);
  });
});
