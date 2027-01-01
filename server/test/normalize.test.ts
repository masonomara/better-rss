import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assignItemKeys,
  BACKFILL_WINDOW_MS,
  cleanDuration,
  cleanFeedTitle,
  MAX_FEED_CATEGORIES,
  MAX_ITEMS_PER_INGEST,
  MAX_SUMMARY_CHARS,
  normalizeFeed,
  parseDate,
  pickItemImage,
  pickMedia,
  sortAt,
  topCategories,
} from '@better-rss/server/normalize.ts';
import type { RawFeed, RawItem } from '@better-rss/server/types.ts';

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
    assert.strictEqual(
      out.items.some((i) => i.title === 't0'),
      false,
    );
    assert.strictEqual(
      out.items.some((i) => i.title === `t${MAX_ITEMS_PER_INGEST + 24}`),
      true,
    );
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
    assert.strictEqual(
      (await normalizeFeed(feed([item({ guid: '1' })]), { feedUrl: yt, fetchedAt })).feed.kind,
      'video',
    );
    const video = item({ guid: '1', enclosures: [{ url: 'https://e.com/v.mp4', type: 'video/mp4' }] });
    assert.strictEqual((await normalizeFeed(feed([video]), { feedUrl, fetchedAt })).feed.kind, 'podcast');
  });

  it('fills media_url, media_type and duration_s', async () => {
    const out = await normalizeFeed(
      feed([
        item({ guid: '1', durationS: 61.6, enclosures: [{ url: 'https://e.com/a.mp3?t=1', type: 'Audio/MPEG' }] }),
        item({ guid: '2' }),
      ]),
      { feedUrl, fetchedAt },
    );
    assert.partialDeepStrictEqual(out.items[0], {
      media_url: 'https://e.com/a.mp3?t=1',
      media_type: 'audio/mpeg',
      duration_s: 62,
    });
    assert.partialDeepStrictEqual(out.items[1], { media_url: null, media_type: null, duration_s: null });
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
        {
          title: 'newyorktimes.com | New York Times | RSS Feeds | Most Popular',
          siteUrl: 'https://www.newyorktimes.com',
        },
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
});

describe('topCategories', () => {
  const withItems = (itemCategories: string[][], categories?: string[]): RawFeed =>
    feed(
      itemCategories.map((list, i) => item({ guid: `g${i}`, categories: list })),
      { categories },
    );

  it('ranks by how often a label appears across items', () => {
    assert.deepStrictEqual(topCategories(withItems([['Space', 'Film'], ['Space'], ['Space', 'Film'], ['Music']])), [
      'Space',
      'Film',
      'Music',
    ]);
  });

  it('weights a feed-level label above any single item label', () => {
    assert.deepStrictEqual(topCategories(withItems([['Space'], ['Space'], ['Space'], ['Space']], ['Science'])), [
      'Science',
      'Space',
    ]);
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

describe('parseDate', () => {
  it('parses RFC 822 with named zones and ISO 8601', () => {
    assert.strictEqual(parseDate('Mon, 15 Jan 2024 12:00:00 EST')?.toISOString(), '2024-01-15T17:00:00.000Z');
    assert.strictEqual(parseDate('2024-01-15T12:00:00Z')?.toISOString(), '2024-01-15T12:00:00.000Z');
    assert.strictEqual(parseDate('2024-01-15T12:00:00+02:00')?.toISOString(), '2024-01-15T10:00:00.000Z');
  });
  it('accepts Date input', () => {
    assert.strictEqual(parseDate(new Date('2024-01-15T12:00:00Z'))?.toISOString(), '2024-01-15T12:00:00.000Z');
  });
  it('returns null for garbage and placeholder dates', () => {
    assert.strictEqual(parseDate('Tuesday'), null);
    assert.strictEqual(parseDate('Thu, 01 Jan 1970 00:00:00 GMT'), null);
    assert.strictEqual(parseDate(''), null);
    assert.strictEqual(parseDate(undefined), null);
  });
});

describe('sortAt', () => {
  const now = new Date('2026-11-20T12:00:00Z');

  it('uses arrival time for late fetches', () => {
    assert.deepStrictEqual(sortAt(new Date('2026-11-20T06:00:00Z'), now), now);
  });
  it('clamps future-dated items to arrival', () => {
    assert.deepStrictEqual(sortAt(new Date('2099-01-01T00:00:00Z'), now), now);
  });
  it('uses arrival when there is no date', () => {
    assert.deepStrictEqual(sortAt(null, now), now);
  });
  it('keeps the publish date for a back catalog', () => {
    const old = new Date('2019-03-01T00:00:00Z');
    assert.deepStrictEqual(sortAt(old, now), old);
  });
  it('switches at the window boundary', () => {
    const edge = new Date(now.getTime() - BACKFILL_WINDOW_MS);
    assert.deepStrictEqual(sortAt(edge, now), now);
    const justOlder = new Date(edge.getTime() - 1);
    assert.deepStrictEqual(sortAt(justOlder, now), justOlder);
  });
  it('reproduces least(coalesce(published, first_seen), first_seen) with a zero window', () => {
    const offsets = [-10 * 86_400_000, -86_400_000, -1000, 0, 1000, 86_400_000, 10 * 86_400_000];
    for (const offset of offsets) {
      const published = new Date(now.getTime() + offset);
      const expected = new Date(Math.min(published.getTime(), now.getTime()));
      assert.deepStrictEqual(sortAt(published, now, 0), expected);
    }
    assert.deepStrictEqual(sortAt(null, now, 0), now);
  });
});

describe('pickItemImage', () => {
  const order = ['mediaImage', 'mediaThumbnail', 'enclosureImage', 'firstContentImage'] as const;

  it('follows the precedence for every subset of candidates', () => {
    for (let mask = 0; mask < 16; mask++) {
      const candidates: Partial<Record<(typeof order)[number], string>> = {};
      order.forEach((key, bit) => {
        if (mask & (1 << bit)) candidates[key] = key;
      });
      const expected = order.find((key) => candidates[key]) ?? null;
      assert.strictEqual(pickItemImage(candidates), expected);
    }
  });
});

describe('pickMedia', () => {
  const base = 'https://e.com/show/';
  const img = { url: 'https://e.com/c.jpg', type: 'image/jpeg' };
  const video = { url: 'https://e.com/v.mp4', type: 'video/mp4' };
  const audio = { url: 'https://e.com/a.mp3', type: 'audio/mpeg' };
  const untyped = { url: 'ep.m4a' };

  it('prefers audio, then video, then an untyped media path', () => {
    assert.deepStrictEqual(pickMedia([img, untyped, video, audio], base), { url: audio.url, type: 'audio/mpeg' });
    assert.deepStrictEqual(pickMedia([img, untyped, video], base), { url: video.url, type: 'video/mp4' });
    assert.deepStrictEqual(pickMedia([img, untyped], base), { url: 'https://e.com/show/ep.m4a', type: null });
  });
  it('ignores images, untyped non-media paths and non-http urls', () => {
    assert.strictEqual(pickMedia([img, { url: 'https://e.com/page.html' }], base), null);
    assert.strictEqual(pickMedia([{ url: 'ftp://e.com/a.mp3', type: 'audio/mpeg' }], base), null);
    assert.strictEqual(pickMedia([], base), null);
  });
  it('upgrades http enclosures to https', () => {
    assert.strictEqual(
      pickMedia([{ url: 'http://e.com/a.mp3', type: 'audio/mpeg' }], base)?.url,
      'https://e.com/a.mp3',
    );
    assert.strictEqual(pickMedia([{ url: 'ep.mp3' }], 'http://e.com/show/')?.url, 'https://e.com/show/ep.mp3');
  });
  it('keeps tracking query strings intact', () => {
    const url = 'https://dts.podtrac.com/redirect.mp3/e.com/a.mp3?utm_source=rss&x=1';
    assert.strictEqual(pickMedia([{ url, type: 'audio/mpeg' }], base)?.url, url);
  });
});

describe('cleanDuration', () => {
  it('rounds valid seconds and drops 0, negative, NaN, and over 24 h', () => {
    assert.strictEqual(cleanDuration(90.4), 90);
    assert.strictEqual(cleanDuration(86_400), 86_400);
    for (const bad of [undefined, 0, -5, Number.NaN, Infinity, 86_401]) assert.strictEqual(cleanDuration(bad), null);
  });
});

describe('assignItemKeys', () => {
  const base = 'https://example.com';

  it('uses a unique GUID', async () => {
    assert.deepStrictEqual(await assignItemKeys([item({ guid: 'a' }), item({ guid: 'b' })], base), ['g:a', 'g:b']);
  });
  it('falls back to the link when every GUID is the same', async () => {
    const keys = await assignItemKeys([item({ guid: '1', link: '/a' }), item({ guid: '1', link: '/b' })], base);
    assert.deepStrictEqual(keys, ['l:https://example.com/a', 'l:https://example.com/b']);
  });
  it('falls back to a hash when GUID and link both repeat', async () => {
    const keys = await assignItemKeys(
      [item({ guid: '1', link: '/a', title: 'x' }), item({ guid: '1', link: '/a', title: 'y' })],
      base,
    );
    assert.strictEqual(
      keys.every((key) => key.startsWith('h:')),
      true,
    );
    assert.strictEqual(new Set(keys).size, 2);
  });
  it('normalizes relative and tracked links before counting', async () => {
    const keys = await assignItemKeys(
      [item({ link: '/a?utm_source=x' }), item({ link: 'https://example.com/a' })],
      base,
    );
    assert.match(keys[0] ?? '', /^h:/);
    assert.match(keys[1] ?? '', /^h:/);
  });
  it('is stable across runs', async () => {
    const items = [item({ title: 'x', published: 'p', summaryHtml: 's' })];
    assert.deepStrictEqual(await assignItemKeys(items, base), await assignItemKeys(items, base));
  });
  it('hashes items with neither GUID nor link', async () => {
    const [key] = await assignItemKeys([item({ title: 'only title' })], base);
    assert.match(key ?? '', /^h:[0-9a-f]{64}$/);
  });
});

describe('cleanFeedTitle', () => {
  for (const [raw, site, publication, section] of [
    [
      'newyorktimes.com | New York Times | RSS Feeds | Most Popular',
      'https://www.newyorktimes.com',
      'New York Times',
      'Most Popular',
    ],
    ['The Verge - All Posts', 'https://www.theverge.com', 'The Verge', 'All Posts'],
    ['Daring Fireball', 'https://daringfireball.net', 'Daring Fireball', null],
    ['RSS', 'https://example.com', 'example.com', null],
    ['RSS Feed', 'https://example.com', 'example.com', null],
    ['Atom XHTML', 'https://atom.example', 'Atom XHTML', null],
    ['Feed Me Weekly', 'https://feedme.example', 'Feed Me Weekly', null],
    ['example.com | Feed', 'https://example.com', 'example.com', null],
    ['Blog – Jane Doe', 'https://janedoe.com', 'Jane Doe', 'Blog'],
    ['WSJ.com: World News', 'https://www.wsj.com/news/world', 'WSJ.com', 'World News'],
    [
      'Phys.org - latest science and technology news stories',
      'https://phys.org/',
      'Phys.org',
      'latest science and technology news stories',
    ],
    ['WSJ.com: World News', 'http://online.wsj.com/page/2_0006.html', 'WSJ.com', 'World News'],
    ['web.dev: Blog', 'https://web.dev/blog', 'web.dev', 'Blog'],
    ['Latest Science News -- ScienceDaily', 'https://www.sciencedaily.com', 'ScienceDaily', 'Latest Science News'],
    ['feeds.other.net | Some Blog Name', 'https://blogname.example', 'Some Blog Name', null],
    ['NYT > Technology', 'https://www.nytimes.com', 'NYT', 'Technology'],
    ['Ben &amp; Jerry&#8217;s Blog', 'https://benjerry.com', 'Ben & Jerry’s Blog', null],
  ] as const) {
    it(`${raw}`, () => {
      assert.deepStrictEqual(cleanFeedTitle(raw, site), { publication, section });
    });
  }

  it('splits colon titles at the first segment (recorded behavior)', () => {
    assert.deepStrictEqual(cleanFeedTitle('Star Wars: News', 'https://starwars.com'), {
      publication: 'Star Wars',
      section: 'News',
    });
  });
});
