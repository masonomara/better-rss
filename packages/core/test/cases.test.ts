import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeBody } from '@better-rss/core/encoding.ts';
import { normalizeFeed } from '@better-rss/core/normalize.ts';
import { parseFeedBody } from '@better-rss/core/parse.ts';
import type { ItemRow } from '@better-rss/core/types.ts';

const fetchedAt = new Date('2026-11-20T12:00:00Z');

async function load(name: string, feedUrl: string, contentType: string | null = null) {
  const bytes = new Uint8Array(readFileSync(new URL(`../fixtures/cases/${name}`, import.meta.url)));
  return normalizeFeed(parseFeedBody(decodeBody(bytes, contentType)), { feedUrl, fetchedAt });
}

const byTitle = (items: ItemRow[], title: string) => {
  const item = items.find((candidate) => candidate.title === title);
  if (!item) throw new Error(`no item titled ${title}`);
  return item;
};

describe('hand-written cases', () => {
  it('nyt-pipes: cleans the V1 title', async () => {
    const { feed } = await load('nyt-pipes.xml', 'https://www.newyorktimes.com/rss');
    expect(feed).toMatchObject({ title: 'New York Times', section: 'Most Popular' });
    expect(feed.title_raw).toBe('newyorktimes.com | New York Times | RSS Feeds | Most Popular');
  });

  it('bad-dates: keeps every item with a sane sort_at', async () => {
    const { items } = await load('bad-dates.xml', 'https://dates.example/rss');
    expect(items).toHaveLength(6);
    expect(byTitle(items, 'No date').published_at).toBeNull();
    expect(byTitle(items, 'Textual date').published_at).toBeNull();
    expect(byTitle(items, 'Epoch date').published_at).toBeNull();
    expect(byTitle(items, 'Future date').sort_at).toBe(fetchedAt.toISOString());
    expect(byTitle(items, 'Old date').sort_at).toBe('2019-03-01T00:00:00.000Z');
    expect(byTitle(items, 'Recent date').sort_at).toBe(fetchedAt.toISOString());
    for (const item of items) expect(Date.parse(item.sort_at)).toBeLessThanOrEqual(fetchedAt.getTime());
  });

  it('entities: decodes once into clean text', async () => {
    const { feed, items } = await load('entities.xml', 'https://entities.example/rss');
    expect(feed.title).toBe('Ben & Jerry’s © Blog');
    expect(items.map((i) => i.title).sort()).toEqual(['Café & Crème — “Quoted”', 'Fish & Chips bold']);
    expect(byTitle(items, 'Café & Crème — “Quoted”').summary).toBe('Escaped & encoded');
  });

  it('markup-title: documents the loss of decoded tags', async () => {
    const { items } = await load('markup-title.xml', 'https://markup.example/rss');
    expect(items[0]?.title).toBe('Using for layout');
  });

  it('duplicate-guids: falls back to link keys', async () => {
    const { items } = await load('duplicate-guids.xml', 'https://dupes.example/rss');
    expect(items).toHaveLength(3);
    expect(items.every((i) => i.item_key.startsWith('l:https://dupes.example/'))).toBe(true);
  });

  it('no-guid-no-link: hash keys and identical items collapse', async () => {
    const { items } = await load('no-guid-no-link.xml', 'https://noid.example/rss');
    expect(items).toHaveLength(2);
    expect(items.every((i) => /^h:[0-9a-f]{64}$/.test(i.item_key))).toBe(true);
  });

  it('latin1: honors the declared charset', async () => {
    const { feed, items } = await load('latin1.xml', 'https://latin.example/rss', 'application/rss+xml');
    expect(feed.title).toBe('Café Latin');
    expect(items[0]?.title).toBe('Über café');
    expect(items[0]?.summary).toBe('crème brûlée');
  });

  it('relative-urls: resolves against the item link', async () => {
    const { items } = await load('relative-urls.xml', 'https://rel.example/blog/rss');
    expect(items[0]?.url).toBe('https://rel.example/blog/post-1');
    expect(items[0]?.content_html).toContain('href="https://rel.example/about"');
    expect(items[0]?.image_url).toBe('https://rel.example/blog/img/hero.png');
  });

  it('tracking-pixel: drops pixels and picks the real image', async () => {
    const { items } = await load('tracking-pixel.xml', 'https://pixel.example/rss');
    expect(items[0]?.content_html).not.toContain('track.example');
    expect(items[0]?.content_html).not.toContain('b.png');
    expect(items[0]?.image_url).toBe('https://pixel.example/real.jpg');
  });

  it('script-and-handlers: strips active content', async () => {
    const { items } = await load('script-and-handlers.xml', 'https://hostile.example/rss');
    const html = items[0]?.content_html ?? '';
    expect(html).toContain('Hi');
    expect(html).not.toMatch(/<script|onclick|onerror|javascript:|evil\.example|display:none|<style/i);
  });

  it('atom-xhtml: maps xhtml titles, content, links and enclosures', async () => {
    const { feed, items } = await load('atom-xhtml.xml', 'https://atom.example/feed.atom');
    expect(feed).toMatchObject({ title: 'Atom XHTML', site_url: 'https://atom.example/', description: 'An atom feed' });
    expect(items[0]).toMatchObject({
      title: 'Hello Atom',
      url: 'https://atom.example/1',
      author: 'Ada',
      image_url: 'https://atom.example/photo.jpg',
      published_at: '2026-11-20T08:00:00.000Z',
    });
    expect(items[0]?.content_html).toContain('Body text');
  });

  it('json-feed: maps items, images and text-only content', async () => {
    const { feed, items } = await load('json-feed.json', 'https://json.example/feed.json', 'application/feed+json');
    expect(feed.site_url).toBe('https://json.example/');
    expect(items).toHaveLength(2);
    expect(byTitle(items, 'First')).toMatchObject({ image_url: 'https://json.example/1.png', author: 'Jo' });
    expect(byTitle(items, 'Second').content_html).toContain('Plain text only');
  });

  it('rdf: maps RSS 1.0 items', async () => {
    const { items } = await load('rdf.xml', 'https://rdf.example/rss');
    expect(items[0]).toMatchObject({ title: 'RDF item', author: 'Rae', published_at: '2026-11-20T08:00:00.000Z' });
  });

  it('podcast: detects the kind and feed image', async () => {
    const { feed, items } = await load('podcast.xml', 'https://show.example/rss');
    expect(feed.kind).toBe('podcast');
    expect(feed.image_url).toBe('https://show.example/cover.jpg');
    expect(items).toHaveLength(2);
  });

  it('youtube: detects video and uses the thumbnail', async () => {
    const { feed, items } = await load('youtube.xml', 'https://www.youtube.com/feeds/videos.xml?channel_id=UCHnyfMqiRRG1u-2MsSQLbXA');
    expect(feed.kind).toBe('video');
    expect(items[0]?.image_url).toBe('https://i.ytimg.com/vi/abc123/hqdefault.jpg');
    expect(items[0]?.url).toBe('https://www.youtube.com/watch?v=abc123');
  });
});
