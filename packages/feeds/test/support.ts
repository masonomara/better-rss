import type { DueFeed, FeedStore } from '@better-rss/feeds/feed-store.ts';
import { FetchError, type Fetcher, type FetchResult, type Validators } from '@better-rss/feeds/safe-fetch.ts';
import type { ClassifyResponse } from '@better-rss/feeds/topics.ts';

export type Route = {
  body?: string | Uint8Array;
  type?: string;
  status?: number;
  etag?: string;
  lastModified?: string;
  error?: FetchError;
  canonical?: string;
  finalUrl?: string;
  visited?: string[];
};

export const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

export const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>newyorktimes.com | New York Times | RSS Feeds | Most Popular</title>
  <link>https://www.newyorktimes.com</link>
  <description>Most popular articles</description>
  <item><title>First story</title><link>https://www.newyorktimes.com/2026/11/20/first.html</link><guid>https://www.newyorktimes.com/2026/11/20/first.html</guid><pubDate>Fri, 20 Nov 2026 09:00:00 GMT</pubDate><description>Summary one</description></item>
  <item><title>Second story</title><link>https://www.newyorktimes.com/2026/11/20/second.html</link><guid>https://www.newyorktimes.com/2026/11/20/second.html</guid><pubDate>Fri, 20 Nov 2026 08:00:00 GMT</pubDate><description>Summary two</description></item>
</channel></rss>`;

export const HOSTILE_MESSY_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
  <title>Ben &amp;amp; Jerry&#8217;s &#169; Blog</title><link>https://messy.example/blog/</link><description>d</description>
  <item><title>Hostile</title><link>https://messy.example/1</link><guid>hostile</guid><pubDate>Fri, 20 Nov 2026 09:00:00 GMT</pubDate>
    <description>Safe summary</description>
    <content:encoded><![CDATA[<p onclick="steal()">Hi</p><script>alert(1)</script><a href="javascript:alert(2)">x</a><img src="https://messy.example/a.png" onerror="steal()"><iframe src="https://evil.example/x"></iframe><style>body{display:none}</style>]]></content:encoded></item>
  <item><title>Double encoded</title><link>https://messy.example/2</link><guid>double</guid><pubDate>Fri, 01 Mar 2019 00:00:00 GMT</pubDate>
    <description>Safe summary</description>
    <content:encoded>&lt;p&gt;Safe&lt;/p&gt;&amp;lt;script&amp;gt;alert(3)&amp;lt;/script&amp;gt;</content:encoded></item>
  <item><title><![CDATA[Fish &amp; Chips <b>bold</b>]]></title><link>https://messy.example/3</link><guid>cdata</guid><pubDate>Mon, 01 Jan 2099 00:00:00 GMT</pubDate>
    <description>&lt;p&gt;Escaped &amp;amp; encoded&lt;/p&gt;&lt;script&gt;alert(4)&lt;/script&gt;</description></item>
  <item><title>Relative and pixel</title><link>/blog/post-1</link><guid isPermaLink="false">rel</guid>
    <content:encoded><![CDATA[<img src="https://track.example/p.gif" width="1" height="1"><p><a href="/about">about</a><img src="img/hero.png" alt="hero"></p><img src="https://messy.example/b.png" width="1">]]></content:encoded></item>
  <item><title>Textual date</title><guid>text</guid><pubDate>Tuesday</pubDate></item>
  <item><title>Epoch date</title><guid>epoch</guid><pubDate>Thu, 01 Jan 1970 00:00:00 GMT</pubDate></item>
</channel></rss>`;

export const DUPE_GUID_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Broken Identity</title><link>https://dupes.example</link><description>d</description>
  <item><title>One</title><link>https://dupes.example/1</link><guid>1</guid><pubDate>Fri, 20 Nov 2026 09:00:00 GMT</pubDate></item>
  <item><title>Two</title><link>https://dupes.example/2</link><guid>1</guid><pubDate>Fri, 20 Nov 2026 08:00:00 GMT</pubDate></item>
  <item><title>Three</title><link>https://dupes.example/3</link><guid>1</guid><pubDate>Fri, 20 Nov 2026 07:00:00 GMT</pubDate></item>
  <item><title>Hash dupe</title><description>same</description><pubDate>Fri, 20 Nov 2026 06:00:00 GMT</pubDate></item>
  <item><title>Hash dupe</title><description>same</description><pubDate>Fri, 20 Nov 2026 06:00:00 GMT</pubDate></item>
</channel></rss>`;

export const ATOM_XHTML = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title type="text">Atom XHTML</title>
  <subtitle>An atom feed</subtitle>
  <link rel="self" href="https://atom.example/feed.atom"/>
  <link rel="alternate" href="https://atom.example/"/>
  <updated>2026-11-20T09:00:00Z</updated>
  <entry>
    <id>tag:atom.example,2026:1</id>
    <title type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml">Hello <b>Atom</b></div></title>
    <link rel="alternate" href="https://atom.example/1"/>
    <link rel="enclosure" href="https://atom.example/photo.jpg" type="image/jpeg"/>
    <published>2026-11-20T08:00:00Z</published>
    <updated>2026-11-20T09:00:00Z</updated>
    <author><name>Ada</name></author>
    <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p onclick="steal()">Body text</p><script>alert(1)</script><a href="javascript:alert(2)">x</a></div></content>
  </entry>
</feed>`;

export const JSON_FEED = JSON.stringify({
  version: 'https://jsonfeed.org/version/1.1',
  title: 'JSON Example',
  home_page_url: 'https://json.example/',
  description: 'A JSON feed',
  items: [
    {
      id: '1',
      url: 'https://json.example/1',
      title: 'First',
      content_html: '<p>Hello JSON</p>',
      summary: 'Hello',
      image: 'https://json.example/1.png',
      date_published: '2026-11-20T08:00:00Z',
      authors: [{ name: 'Jo' }],
    },
    {
      id: '2',
      url: 'https://json.example/2',
      title: 'Second',
      content_text: '<script>alert(1)</script>Plain text only',
      date_published: '2026-11-19T08:00:00Z',
      attachments: [{ url: 'https://json.example/2.mp3', mime_type: 'audio/mpeg' }],
    },
  ],
});

export const PODCAST_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>
  <title>Pod Example</title><link>https://pod.example/</link><description>A podcast</description>
  <itunes:image href="https://pod.example/cover.jpg"/>
  <item><title>Long</title><guid>ep1</guid><pubDate>Fri, 20 Nov 2026 09:00:00 GMT</pubDate>
    <enclosure url="https://dts.podtrac.com/redirect.mp3/pod.example/ep1.mp3?utm_source=feed&amp;t=1" length="1" type="audio/mpeg"/>
    <itunes:duration>1:02:03</itunes:duration></item>
  <item><title>Untyped</title><guid>ep2</guid><pubDate>Thu, 19 Nov 2026 09:00:00 GMT</pubDate>
    <enclosure url="/media/ep2.m4a" length="1"/>
    <itunes:duration>45:00</itunes:duration></item>
  <item><title>Short</title><guid>ep3</guid><pubDate>Wed, 18 Nov 2026 09:00:00 GMT</pubDate>
    <enclosure url="https://pod.example/ep3.mp3" length="1" type="audio/mpeg"/>
    <itunes:duration>90</itunes:duration></item>
  <item><title>Zero</title><guid>ep4</guid><pubDate>Tue, 17 Nov 2026 09:00:00 GMT</pubDate>
    <enclosure url="https://pod.example/ep4.mp3" length="1" type="audio/mpeg"/>
    <itunes:duration>0</itunes:duration></item>
</channel></rss>`;

export const SEAM_FEEDS = [
  ['hostile-messy.xml', HOSTILE_MESSY_RSS, 'application/rss+xml'],
  ['dupe-guid.xml', DUPE_GUID_RSS, 'application/rss+xml'],
  ['atom-xhtml.xml', ATOM_XHTML, 'application/atom+xml'],
  ['json-feed.json', JSON_FEED, 'application/feed+json'],
  ['podcast.xml', PODCAST_RSS, 'application/rss+xml'],
] as const;

/** A feed as the store hands it out for a refresh; tests override the fields they care about. */
export const dueFeed = (overrides: Partial<DueFeed> = {}): DueFeed => ({
  id: 'f1',
  url: 'https://blog.test/feed',
  etag: null,
  last_modified: null,
  content_hash: null,
  last_fetched_at: null,
  fetch_interval_s: 3600,
  consecutive_errors: 0,
  gone_since: null,
  fetch_ms_avg: null,
  redirect_url: null,
  redirect_hits: 0,
  followers: 5,
  owner_id: null,
  ...overrides,
});

/** A FeedStore that finds nothing, saves under the given id or 'feed-1', and records nothing. */
export const stubFeedStore = (overrides: Partial<FeedStore> = {}): FeedStore => ({
  claim: async () => [],
  find: async () => null,
  save: async ({ items, feedId }) => ({ feedId: feedId ?? 'feed-1', inserted: items.length }),
  record: async () => {},
  moveUrl: async (feedId) => feedId,
  ...overrides,
});

/** A classifier answer: a safe, non-spam verdict with these topics unless `over` says otherwise. */
export const classifyResponse = (
  topics: { name: string; weight: number }[],
  over: Partial<ClassifyResponse> = {},
): ClassifyResponse => ({
  guard: { safe: true, categories: [] },
  suggestion: { spam: false, topics },
  model: 'test-model',
  ...over,
});

export type FixtureFetcher = Fetcher & { calls: string[]; validators: (Validators | undefined)[] };

export function fixtureFetcher(routes: Record<string, Route>): FixtureFetcher {
  const calls: string[] = [];
  const validators: (Validators | undefined)[] = [];
  const fetcher: Fetcher = async (url, sent) => {
    calls.push(url);
    validators.push(sent);
    const route = routes[url];
    if (!route) throw new FetchError('http', 'HTTP 404', 404);
    if (route.error) throw route.error;
    const headers = new Headers({ 'content-type': route.type ?? 'text/html' });
    if (route.etag) headers.set('etag', route.etag);
    if (route.lastModified) headers.set('last-modified', route.lastModified);
    const matches = route.etag !== undefined && sent?.etag === route.etag;
    const body = typeof route.body === 'string' ? encode(route.body) : (route.body ?? new Uint8Array());
    const result: FetchResult = {
      status: matches ? 304 : (route.status ?? 200),
      url: route.finalUrl ?? url,
      canonicalUrl: route.canonical ?? url,
      visited: route.visited ?? [url],
      headers,
      bytes: matches ? new Uint8Array() : body,
    };
    return result;
  };
  return Object.assign(fetcher, { calls, validators });
}
