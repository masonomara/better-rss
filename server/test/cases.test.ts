import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeFeed } from '@better-rss/server/normalize.ts';
import { parseFeedBody } from '@better-rss/server/parse.ts';
import { decodeBody } from '@better-rss/server/safe-fetch.ts';
import type { FeedRow, ItemRow } from '@better-rss/server/types.ts';
import { ATOM_XHTML, DUPE_GUID_RSS, encode, HOSTILE_MESSY_RSS, JSON_FEED, PODCAST_RSS } from './support.ts';

const fetchedAt = new Date('2026-11-20T12:00:00Z');
const HTTP_URL = /^https?:\/\/\S+$/;
const LEFTOVER_MARKUP =
  /<\/?(p|div|span|a|b|i|em|strong|br|img|ul|ol|li|h[1-6]|code|pre|table|script|style)\b|&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/i;
const ACTIVE_CONTENT =
  /<script|\son\w+\s*=|javascript:|<style|<iframe\s[^>]*src="(?!https:\/\/(www\.youtube(-nocookie)?\.com|player\.vimeo\.com)\/)/i;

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
    for (const url of [item.url, item.image_url, item.media_url]) if (url) assert.match(url, HTTP_URL);
  }
}

async function runPipeline(body: string, feedUrl: string, contentType: string | null = null) {
  const result = await normalizeFeed(parseFeedBody(decodeBody(encode(body), contentType)), { feedUrl, fetchedAt });
  assertFeedInvariants(result.feed, result.items, feedUrl);
  return result;
}

const byTitle = (items: ItemRow[], title: string) => {
  const item = items.find((candidate) => candidate.title === title);
  if (!item) throw new Error(`no item titled ${title}`);
  return item;
};

describe('pipeline seam cases', () => {
  it('hostile-messy RSS: sanitizes active content, prevents double-decoding XSS, resolves URLs, drops pixels, and clamps dates', async () => {
    const { feed, items } = await runPipeline(HOSTILE_MESSY_RSS, 'https://messy.example/blog/rss');
    assert.strictEqual(feed.title, 'Ben & Jerry’s © Blog');
    assert.strictEqual(items.length, 6);

    const hostile = byTitle(items, 'Hostile');
    assert.ok(hostile.content_html?.includes('Hi'));
    assert.doesNotMatch(
      hostile.content_html ?? '',
      /<script|onclick|onerror|javascript:|evil\.example|display:none|<style/i,
    );

    const doubleEncoded = byTitle(items, 'Double encoded');
    assert.doesNotMatch(doubleEncoded.content_html ?? '', /<script/i);
    assert.ok(doubleEncoded.content_html?.includes('&lt;script&gt;'));
    assert.strictEqual(doubleEncoded.sort_at, '2019-03-01T00:00:00.000Z');

    const cdata = byTitle(items, 'Fish & Chips bold');
    assert.strictEqual(cdata.summary, 'Escaped & encoded');
    assert.doesNotMatch(cdata.content_html ?? '', /<script/i);
    assert.strictEqual(cdata.sort_at, fetchedAt.toISOString());

    const rel = byTitle(items, 'Relative and pixel');
    assert.strictEqual(rel.url, 'https://messy.example/blog/post-1');
    assert.ok(rel.content_html?.includes('href="https://messy.example/about"'));
    assert.ok(!rel.content_html?.includes('track.example'));
    assert.ok(!rel.content_html?.includes('b.png'));
    assert.strictEqual(rel.image_url, 'https://messy.example/blog/img/hero.png');
    assert.strictEqual(rel.published_at, null);

    assert.strictEqual(byTitle(items, 'Textual date').published_at, null);
    assert.strictEqual(byTitle(items, 'Epoch date').published_at, null);
  });

  it('broken-identity RSS: falls back to link keys for duplicate GUIDs and collapses identical hash-keyed items', async () => {
    const { items } = await runPipeline(DUPE_GUID_RSS, 'https://dupes.example/rss');
    assert.strictEqual(items.length, 4);
    assert.deepStrictEqual(items.filter((i) => i.item_key.startsWith('l:https://dupes.example/')).length, 3);
    assert.match(byTitle(items, 'Hash dupe').item_key, /^h:[0-9a-f]{64}$/);
  });

  it('atom-xhtml: maps XHTML titles, enclosures and strips hostile XHTML content', async () => {
    const { feed, items } = await runPipeline(ATOM_XHTML, 'https://atom.example/feed.atom', 'application/atom+xml');
    assert.partialDeepStrictEqual(feed, {
      title: 'Atom XHTML',
      site_url: 'https://atom.example/',
      description: 'An atom feed',
    });
    assert.partialDeepStrictEqual(items[0], {
      title: 'Hello Atom',
      url: 'https://atom.example/1',
      author: 'Ada',
      image_url: 'https://atom.example/photo.jpg',
      published_at: '2026-11-20T08:00:00.000Z',
    });
    assert.ok(items[0]?.content_html?.includes('Body text'));
    assert.doesNotMatch(items[0]?.content_html ?? '', /<script|onclick|javascript:/i);
  });

  it('json-feed: maps items, images and sanitizes text-only content', async () => {
    const { feed, items } = await runPipeline(JSON_FEED, 'https://json.example/feed.json', 'application/feed+json');
    assert.strictEqual(feed.site_url, 'https://json.example/');
    assert.strictEqual(items.length, 2);
    assert.partialDeepStrictEqual(byTitle(items, 'First'), { image_url: 'https://json.example/1.png', author: 'Jo' });
    const second = byTitle(items, 'Second');
    assert.ok(second.content_html?.includes('Plain text only'));
    assert.doesNotMatch(second.content_html ?? '', /<script/i);
  });

  it('podcast RSS: keeps the playable enclosure with its query string and maps itunes:duration', async () => {
    const { feed, items } = await runPipeline(PODCAST_RSS, 'https://pod.example/feed.xml', 'application/rss+xml');
    assert.strictEqual(feed.kind, 'podcast');
    assert.partialDeepStrictEqual(byTitle(items, 'Long'), {
      media_url: 'https://dts.podtrac.com/redirect.mp3/pod.example/ep1.mp3?utm_source=feed&t=1',
      media_type: 'audio/mpeg',
      duration_s: 3723,
    });
    assert.partialDeepStrictEqual(byTitle(items, 'Untyped'), {
      media_url: 'https://pod.example/media/ep2.m4a',
      media_type: null,
      duration_s: 2700,
    });
    assert.strictEqual(byTitle(items, 'Short').duration_s, 90);
    assert.partialDeepStrictEqual(byTitle(items, 'Zero'), {
      media_url: 'https://pod.example/ep4.mp3',
      duration_s: null,
    });
  });
});
