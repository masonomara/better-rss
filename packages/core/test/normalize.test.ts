import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_FEED_CATEGORIES, MAX_ITEMS_PER_INGEST, MAX_SUMMARY_CHARS, normalizeFeed, topCategories } from '@better-rss/core/normalize.ts';
import type { RawFeed, RawItem } from '@better-rss/core/types.ts';

const fetchedAt = new Date('2026-11-20T12:00:00Z');
const feedUrl = 'https://example.com/feed';
const item = (fields: Partial<RawItem>): RawItem => ({ enclosures: [], ...fields });
const feed = (items: RawItem[], fields: Partial<RawFeed> = {}): RawFeed => ({ items, ...fields });

describe('normalizeFeed', () => {
  it('keeps only the newest items', async () => {
    const items = Array.from({ length: MAX_ITEMS_PER_INGEST + 25 }, (_, i) =>
      item({ guid: `g${i}`, title: `t${i}`, published: new Date(Date.UTC(2024, 0, 1, 0, i)).toISOString() }),
    );
    const out = await normalizeFeed(feed(items), { feedUrl, fetchedAt });
    assert.strictEqual(out.items.length, MAX_ITEMS_PER_INGEST);
    assert.strictEqual(out.items.some((i) => i.title === 't0'), false);
    assert.strictEqual(out.items.some((i) => i.title === `t${MAX_ITEMS_PER_INGEST + 24}`), true);
  });

  it('collapses identical duplicates inside one document', async () => {
    const dup = item({ title: 'same', summaryHtml: 'same' });
    const out = await normalizeFeed(feed([dup, { ...dup }]), { feedUrl, fetchedAt });
    assert.strictEqual(out.items.length, 1);
  });

  it('detects video, podcast and article kinds', async () => {
    const audio = item({ guid: '1', enclosures: [{ url: 'https://e.com/a.mp3', type: 'audio/mpeg' }] });
    assert.strictEqual((await normalizeFeed(feed([audio]), { feedUrl, fetchedAt })).feed.kind, 'podcast');
    assert.strictEqual((await normalizeFeed(feed([item({ guid: '1' })]), { feedUrl, fetchedAt })).feed.kind, 'article');
    const yt = 'https://www.youtube.com/feeds/videos.xml?channel_id=UC1';
    assert.strictEqual((await normalizeFeed(feed([item({ guid: '1' })]), { feedUrl: yt, fetchedAt })).feed.kind, 'video');
  });

  it('falls back to the site og:image for the feed image and leaves item images null', async () => {
    const out = await normalizeFeed(feed([item({ guid: '1', title: 'x' })]), {
      feedUrl,
      fetchedAt,
      site: { url: 'https://example.com', ogImage: 'https://example.com/og.png' },
    });
    assert.strictEqual(out.feed.image_url, 'https://example.com/og.png');
    assert.strictEqual(out.items[0]?.image_url, null);
  });

  it('truncates summaries and stamps first_seen_at', async () => {
    const long = Array.from({ length: 200 }, () => 'word').join(' ');
    const out = await normalizeFeed(feed([item({ guid: '1', summaryHtml: `<p>${long}</p>` })]), { feedUrl, fetchedAt });
    assert.ok((out.items[0]?.summary.length ?? Infinity) <= MAX_SUMMARY_CHARS + 1);
    assert.strictEqual(out.items[0]?.first_seen_at, fetchedAt.toISOString());
  });

  it('sets sort_at from the date rules and never drops undated items', async () => {
    const out = await normalizeFeed(
      feed([
        item({ guid: 'a', published: 'Tuesday' }),
        item({ guid: 'b', published: '2099-01-01T00:00:00Z' }),
        item({ guid: 'c', published: '2019-03-01T00:00:00Z' }),
        item({ guid: 'd', updated: '2026-11-20T06:00:00Z' }),
      ]),
      { feedUrl, fetchedAt },
    );
    const byKey = Object.fromEntries(out.items.map((i) => [i.item_key, i]));
    assert.strictEqual(byKey['g:a']?.published_at, null);
    assert.strictEqual(byKey['g:a']?.sort_at, fetchedAt.toISOString());
    assert.strictEqual(byKey['g:b']?.sort_at, fetchedAt.toISOString());
    assert.strictEqual(byKey['g:c']?.sort_at, '2019-03-01T00:00:00.000Z');
    assert.strictEqual(byKey['g:d']?.published_at, '2026-11-20T06:00:00.000Z');
    assert.strictEqual(byKey['g:d']?.sort_at, fetchedAt.toISOString());
  });

  it('orders a first ingest by publish date, still clamping future and undated items', async () => {
    const out = await normalizeFeed(
      feed([
        item({ guid: 'a', published: 'Tuesday' }),
        item({ guid: 'b', published: '2099-01-01T00:00:00Z' }),
        item({ guid: 'c', published: '2026-11-20T06:00:00Z' }),
        item({ guid: 'd', published: '2019-03-01T00:00:00Z' }),
      ]),
      { feedUrl, fetchedAt, firstIngest: true },
    );
    const byKey = Object.fromEntries(out.items.map((i) => [i.item_key, i]));
    assert.strictEqual(byKey['g:a']?.sort_at, fetchedAt.toISOString());
    assert.strictEqual(byKey['g:b']?.sort_at, fetchedAt.toISOString());
    assert.strictEqual(byKey['g:c']?.sort_at, '2026-11-20T06:00:00.000Z');
    assert.strictEqual(byKey['g:d']?.sort_at, '2019-03-01T00:00:00.000Z');
  });

  it('cleans titles, resolves urls and sanitizes content', async () => {
    const out = await normalizeFeed(
      feed(
        [
          item({
            guid: '1',
            link: '/post/1',
            title: 'Ben &amp; Jerry',
            html: '<p onclick="x()">hi</p><img src="a.png"><script>x</script>',
          }),
        ],
        { title: 'newyorktimes.com | New York Times | RSS Feeds | Most Popular', siteUrl: 'https://www.newyorktimes.com' },
      ),
      { feedUrl: 'https://www.newyorktimes.com/rss', fetchedAt },
    );
    assert.partialDeepStrictEqual(out.feed, { title: 'New York Times', section: 'Most Popular' });
    assert.partialDeepStrictEqual(out.items[0], {
      url: 'https://www.newyorktimes.com/post/1',
      title: 'Ben & Jerry',
      image_url: 'https://www.newyorktimes.com/post/a.png',
    });
    assert.doesNotMatch(out.items[0]?.content_html ?? '', /onclick|<script/);
  });

  it('produces JSON-serializable rows', async () => {
    const out = await normalizeFeed(feed([item({ guid: '1', title: 't' })]), { feedUrl, fetchedAt });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(out)), out);
  });
});

describe('topCategories', () => {
  const withItems = (itemCategories: string[][], categories?: string[]): RawFeed =>
    feed(itemCategories.map((list, i) => item({ guid: `g${i}`, categories: list })), { categories });

  it('ranks by how often a label appears across items', () => {
    assert.deepStrictEqual(topCategories(withItems([['Space', 'Film'], ['Space'], ['Space', 'Film'], ['Music']])), ['Space', 'Film', 'Music']);
  });

  it('weights a feed-level label above any single item label', () => {
    assert.deepStrictEqual(topCategories(withItems([['Space'], ['Space'], ['Space'], ['Space']], ['Science'])), ['Science', 'Space']);
  });

  it('folds case and keeps the first spelling', () => {
    assert.deepStrictEqual(topCategories(withItems([['AI'], ['ai'], ['Ai']])), ['AI']);
  });

  it('breaks ties alphabetically', () => {
    assert.deepStrictEqual(topCategories(withItems([['Zebra'], ['Apple']])), ['Apple', 'Zebra']);
  });

  it('keeps at most ten, strips markup and drops empty or very long labels', () => {
    const labels = Array.from({ length: 14 }, (_, i) => `Label ${String(i).padStart(2, '0')}`);
    const result = topCategories(withItems([[...labels, '<b>Bold</b>', '', '   ', 'x'.repeat(41)]]));
    assert.strictEqual(result.length, MAX_FEED_CATEGORIES);
    assert.deepStrictEqual(topCategories(withItems([['<b>Bold</b>', '', 'x'.repeat(41)]])), ['Bold']);
  });

  it('returns an empty list when nothing is labelled', () => {
    assert.deepStrictEqual(topCategories(feed([item({ guid: '1' })])), []);
  });

  it('lands on the feed row', async () => {
    const out = await normalizeFeed(withItems([['Space'], ['Space', 'Film']]), { feedUrl, fetchedAt });
    assert.deepStrictEqual(out.feed.categories, ['Space', 'Film']);
  });
});
