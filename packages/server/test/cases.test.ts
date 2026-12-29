import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeFeed } from '@better-rss/server/normalize.ts';
import { parseFeedBody } from '@better-rss/server/parse.ts';
import { decodeBody } from '@better-rss/server/safe-fetch.ts';
import type { FeedRow, ItemRow } from '@better-rss/core/types.ts';

const fetchedAt = new Date('2026-11-20T12:00:00Z');
const HTTP_URL = /^https?:\/\/\S+$/;
const LEFTOVER_MARKUP = /<\/?(p|div|span|a|b|i|em|strong|br|img|ul|ol|li|h[1-6]|code|pre|table|script|style)\b|&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/i;
const ACTIVE_CONTENT = /<script|\son\w+\s*=|javascript:|<style|<iframe\s[^>]*src="(?!https:\/\/(www\.youtube(-nocookie)?\.com|player\.vimeo\.com)\/)/i;

function assertFeedInvariants(feed: FeedRow, items: ItemRow[], feedUrl: string) {
  assert.strictEqual(feed.url, feedUrl);
  assert.ok(feed.title.length > 0);
  assert.doesNotMatch(feed.title, LEFTOVER_MARKUP);
  assert.ok(!feed.title.includes('|'));
  assert.doesNotMatch(feed.section ?? '', LEFTOVER_MARKUP);
  for (const url of [feed.site_url, feed.image_url]) if (url) assert.match(url, HTTP_URL);

  assert.ok(items.length > 0);
  assert.strictEqual(new Set(items.map((item) => item.item_key)).size, items.length);
  for (const item of items) {
    assert.ok(Date.parse(item.sort_at) <= fetchedAt.getTime());
    assert.ok(!Number.isNaN(Date.parse(item.sort_at)));
    assert.doesNotMatch(item.title, LEFTOVER_MARKUP);
    assert.doesNotMatch(item.summary, LEFTOVER_MARKUP);
    assert.ok(item.summary.length <= 301);
    assert.doesNotMatch(item.content_html ?? '', ACTIVE_CONTENT);
    for (const url of [item.url, item.image_url]) if (url) assert.match(url, HTTP_URL);
  }
}

async function load(name: string, feedUrl: string, contentType: string | null = null) {
  const bytes = new Uint8Array(readFileSync(new URL(`../fixtures/cases/${name}`, import.meta.url)));
  const result = await normalizeFeed(parseFeedBody(decodeBody(bytes, contentType)), { feedUrl, fetchedAt });
  assertFeedInvariants(result.feed, result.items, feedUrl);
  return result;
}

const byTitle = (items: ItemRow[], title: string) => {
  const item = items.find((candidate) => candidate.title === title);
  if (!item) throw new Error(`no item titled ${title}`);
  return item;
};

describe('hand-written cases', () => {
  it('nyt-pipes: cleans the V1 title', async () => {
    const { feed } = await load('nyt-pipes.xml', 'https://www.newyorktimes.com/rss');
    assert.partialDeepStrictEqual(feed, { title: 'New York Times', section: 'Most Popular' });
    assert.strictEqual(feed.title_raw, 'newyorktimes.com | New York Times | RSS Feeds | Most Popular');
  });

  it('bad-dates: keeps every item with a sane sort_at', async () => {
    const { items } = await load('bad-dates.xml', 'https://dates.example/rss');
    assert.strictEqual(items.length, 6);
    assert.strictEqual(byTitle(items, 'No date').published_at, null);
    assert.strictEqual(byTitle(items, 'Textual date').published_at, null);
    assert.strictEqual(byTitle(items, 'Epoch date').published_at, null);
    assert.strictEqual(byTitle(items, 'Future date').sort_at, fetchedAt.toISOString());
    assert.strictEqual(byTitle(items, 'Old date').sort_at, '2019-03-01T00:00:00.000Z');
    assert.strictEqual(byTitle(items, 'Recent date').sort_at, fetchedAt.toISOString());
    for (const item of items) assert.ok(Date.parse(item.sort_at) <= fetchedAt.getTime());
  });

  it('entities: decodes once into clean text', async () => {
    const { feed, items } = await load('entities.xml', 'https://entities.example/rss');
    assert.strictEqual(feed.title, 'Ben & Jerry’s © Blog');
    assert.deepStrictEqual(items.map((i) => i.title).sort(), ['Café & Crème — “Quoted”', 'Fish & Chips bold']);
    assert.strictEqual(byTitle(items, 'Café & Crème — “Quoted”').summary, 'Escaped & encoded');
  });

  it('markup-title: documents the loss of decoded tags', async () => {
    const { items } = await load('markup-title.xml', 'https://markup.example/rss');
    assert.strictEqual(items[0]?.title, 'Using for layout');
  });

  it('duplicate-guids: falls back to link keys', async () => {
    const { items } = await load('duplicate-guids.xml', 'https://dupes.example/rss');
    assert.strictEqual(items.length, 3);
    assert.strictEqual(items.every((i) => i.item_key.startsWith('l:https://dupes.example/')), true);
  });

  it('no-guid-no-link: hash keys and identical items collapse', async () => {
    const { items } = await load('no-guid-no-link.xml', 'https://noid.example/rss');
    assert.strictEqual(items.length, 2);
    assert.strictEqual(items.every((i) => /^h:[0-9a-f]{64}$/.test(i.item_key)), true);
  });

  it('latin1: honors the declared charset', async () => {
    const { feed, items } = await load('latin1.xml', 'https://latin.example/rss', 'application/rss+xml');
    assert.strictEqual(feed.title, 'Café Latin');
    assert.strictEqual(items[0]?.title, 'Über café');
    assert.strictEqual(items[0]?.summary, 'crème brûlée');
  });

  it('relative-urls: resolves against the item link', async () => {
    const { items } = await load('relative-urls.xml', 'https://rel.example/blog/rss');
    assert.strictEqual(items[0]?.url, 'https://rel.example/blog/post-1');
    assert.ok(items[0]?.content_html?.includes('href="https://rel.example/about"'));
    assert.strictEqual(items[0]?.image_url, 'https://rel.example/blog/img/hero.png');
  });

  it('tracking-pixel: drops pixels and picks the real image', async () => {
    const { items } = await load('tracking-pixel.xml', 'https://pixel.example/rss');
    assert.ok(!items[0]?.content_html?.includes('track.example'));
    assert.ok(!items[0]?.content_html?.includes('b.png'));
    assert.strictEqual(items[0]?.image_url, 'https://pixel.example/real.jpg');
  });

  it('script-and-handlers: strips active content', async () => {
    const { items } = await load('script-and-handlers.xml', 'https://hostile.example/rss');
    const html = items[0]?.content_html ?? '';
    assert.ok(html.includes('Hi'));
    assert.doesNotMatch(html, /<script|onclick|onerror|javascript:|evil\.example|display:none|<style/i);
  });

  it('atom-xhtml: maps xhtml titles, content, links and enclosures', async () => {
    const { feed, items } = await load('atom-xhtml.xml', 'https://atom.example/feed.atom');
    assert.partialDeepStrictEqual(feed, { title: 'Atom XHTML', site_url: 'https://atom.example/', description: 'An atom feed' });
    assert.partialDeepStrictEqual(items[0], {
      title: 'Hello Atom',
      url: 'https://atom.example/1',
      author: 'Ada',
      image_url: 'https://atom.example/photo.jpg',
      published_at: '2026-11-20T08:00:00.000Z',
    });
    assert.ok(items[0]?.content_html?.includes('Body text'));
  });

  it('json-feed: maps items, images and text-only content', async () => {
    const { feed, items } = await load('json-feed.json', 'https://json.example/feed.json', 'application/feed+json');
    assert.strictEqual(feed.site_url, 'https://json.example/');
    assert.strictEqual(items.length, 2);
    assert.partialDeepStrictEqual(byTitle(items, 'First'), { image_url: 'https://json.example/1.png', author: 'Jo' });
    assert.ok(byTitle(items, 'Second').content_html?.includes('Plain text only'));
  });

  it('rdf: maps RSS 1.0 items', async () => {
    const { items } = await load('rdf.xml', 'https://rdf.example/rss');
    assert.partialDeepStrictEqual(items[0], { title: 'RDF item', author: 'Rae', published_at: '2026-11-20T08:00:00.000Z' });
  });

  it('podcast: detects the kind and feed image', async () => {
    const { feed, items } = await load('podcast.xml', 'https://show.example/rss');
    assert.strictEqual(feed.kind, 'podcast');
    assert.strictEqual(feed.image_url, 'https://show.example/cover.jpg');
    assert.strictEqual(items.length, 2);
  });

  it('youtube: detects video and uses the thumbnail', async () => {
    const { feed, items } = await load('youtube.xml', 'https://www.youtube.com/feeds/videos.xml?channel_id=UCHnyfMqiRRG1u-2MsSQLbXA');
    assert.strictEqual(feed.kind, 'video');
    assert.strictEqual(items[0]?.image_url, 'https://i.ytimg.com/vi/abc123/hqdefault.jpg');
    assert.strictEqual(items[0]?.url, 'https://www.youtube.com/watch?v=abc123');
  });
});
