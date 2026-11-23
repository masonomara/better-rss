import { describe, expect, it } from 'vitest';
import { readOpml } from '../src/opml.ts';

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
