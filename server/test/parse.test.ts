import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NotAFeedError, parseFeedBody } from '@better-rss/server/parse.ts';

describe('parseFeedBody', () => {
  it('maps RSS items including content:encoded, enclosures and media', () => {
    const feed = parseFeedBody(`<?xml version="1.0"?>
      <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"
           xmlns:media="http://search.yahoo.com/mrss/" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel><title>T</title><link>https://e.com</link><description>D</description><ttl>30</ttl>
          <item><title>One</title><link>https://e.com/1</link><guid isPermaLink="false">g1</guid>
            <description>short</description><content:encoded><![CDATA[<p>long</p>]]></content:encoded>
            <pubDate>Mon, 15 Jan 2024 12:00:00 GMT</pubDate><dc:creator>Ann</dc:creator>
            <enclosure url="https://e.com/a.mp3" length="1" type="audio/mpeg"/>
            <media:thumbnail url="https://e.com/t.jpg"/>
          </item>
        </channel></rss>`);
    assert.partialDeepStrictEqual(feed, { title: 'T', siteUrl: 'https://e.com', ttl: 30 });
    assert.partialDeepStrictEqual(feed.items[0], {
      guid: 'g1',
      link: 'https://e.com/1',
      title: 'One',
      html: '<p>long</p>',
      summaryHtml: 'short',
      published: 'Mon, 15 Jan 2024 12:00:00 GMT',
      author: 'Ann',
      enclosures: [{ url: 'https://e.com/a.mp3', type: 'audio/mpeg' }],
      mediaThumbnail: 'https://e.com/t.jpg',
    });
  });

  it('maps Atom entries with alternate links, html content and enclosures', () => {
    const feed = parseFeedBody(`<?xml version="1.0"?>
      <feed xmlns="http://www.w3.org/2005/Atom"><title>A</title>
        <link rel="self" href="https://e.com/atom"/><link rel="alternate" href="https://e.com"/>
        <entry><id>urn:1</id><title>E1</title><link rel="alternate" href="https://e.com/1"/>
          <link rel="enclosure" href="https://e.com/p.png" type="image/png"/>
          <content type="html">&lt;p&gt;body&lt;/p&gt;</content>
          <published>2024-01-15T12:00:00Z</published><updated>2024-01-16T12:00:00Z</updated>
          <author><name>Bob</name></author></entry></feed>`);
    assert.strictEqual(feed.siteUrl, 'https://e.com');
    assert.partialDeepStrictEqual(feed.items[0], {
      guid: 'urn:1',
      link: 'https://e.com/1',
      html: '<p>body</p>',
      published: '2024-01-15T12:00:00Z',
      updated: '2024-01-16T12:00:00Z',
      author: 'Bob',
      enclosures: [{ url: 'https://e.com/p.png', type: 'image/png' }],
    });
  });

  it('maps Atom XHTML titles and content and YouTube media:group thumbnails', () => {
    const feed = parseFeedBody(`<?xml version="1.0"?>
      <feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
        <title>YT</title>
        <entry><id>yt:video:abc</id>
          <title type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml">Hello <b>Atom</b></div></title>
          <link rel="alternate" href="https://www.youtube.com/watch?v=abc"/>
          <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Body text</p></div></content>
          <media:group><media:thumbnail url="https://i.ytimg.com/vi/abc/hqdefault.jpg"/></media:group>
        </entry></feed>`);
    assert.ok(feed.items[0]?.title?.includes('Hello <b>Atom</b>'));
    assert.ok(feed.items[0]?.html?.includes('<p>Body text</p>'));
    assert.strictEqual(feed.items[0]?.mediaThumbnail, 'https://i.ytimg.com/vi/abc/hqdefault.jpg');
  });

  it('maps JSON Feed items', () => {
    const feed = parseFeedBody(
      JSON.stringify({
        version: 'https://jsonfeed.org/version/1.1',
        title: 'J',
        home_page_url: 'https://j.com',
        items: [
          {
            id: '1',
            url: 'https://j.com/1',
            title: 'Item',
            content_html: '<p>c</p>',
            summary: 's',
            image: 'https://j.com/i.png',
            date_published: '2024-01-15T12:00:00Z',
            authors: [{ name: 'Cy' }],
            attachments: [{ url: 'https://j.com/a.mp3', mime_type: 'audio/mpeg' }],
          },
          {
            id: '2',
            url: 'https://j.com/2',
            title: 'Text only',
            content_text: 'Plain text only',
          },
        ],
      }),
    );
    assert.strictEqual(feed.siteUrl, 'https://j.com');
    assert.partialDeepStrictEqual(feed.items[0], {
      guid: '1',
      html: '<p>c</p>',
      summaryHtml: 's',
      mediaImage: 'https://j.com/i.png',
      author: 'Cy',
      enclosures: [{ url: 'https://j.com/a.mp3', type: 'audio/mpeg' }],
    });
    assert.strictEqual(feed.items[1]?.html, 'Plain text only');
  });

  it('maps RDF items', () => {
    const feed = parseFeedBody(`<?xml version="1.0"?>
      <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/"
               xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel rdf:about="https://r.com"><title>R</title><link>https://r.com</link><description>d</description></channel>
        <item rdf:about="https://r.com/1"><title>I</title><link>https://r.com/1</link><description>x</description>
          <dc:date>2024-01-15T12:00:00Z</dc:date><dc:creator>Di</dc:creator></item></rdf:RDF>`);
    assert.partialDeepStrictEqual(feed.items[0], {
      link: 'https://r.com/1',
      published: '2024-01-15T12:00:00Z',
      author: 'Di',
    });
  });

  it('reads itunes:duration in HH:MM:SS, MM:SS and seconds forms', () => {
    const feed = parseFeedBody(`<?xml version="1.0"?>
      <rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
        <channel><title>T</title><link>https://e.com</link><description>D</description>
          <item><title>A</title><itunes:duration>1:02:03</itunes:duration></item>
          <item><title>B</title><itunes:duration>45:00</itunes:duration></item>
          <item><title>C</title><itunes:duration>90</itunes:duration></item>
          <item><title>D</title></item>
        </channel></rss>`);
    assert.deepStrictEqual(
      feed.items.map((i) => i.durationS),
      [3723, 2700, 90, undefined],
    );
  });

  it('reads JSON Feed attachment duration_in_seconds', () => {
    const feed = parseFeedBody(
      JSON.stringify({
        version: 'https://jsonfeed.org/version/1.1',
        title: 'T',
        items: [
          {
            id: '1',
            content_text: 'x',
            attachments: [{ url: 'https://j.com/a.mp3', mime_type: 'audio/mpeg', duration_in_seconds: 1800 }],
          },
          { id: '2', content_text: 'y' },
        ],
      }),
    );
    assert.deepStrictEqual(
      feed.items.map((i) => i.durationS),
      [1800, undefined],
    );
  });

  it('throws NotAFeedError for HTML and garbage', () => {
    assert.throws(() => parseFeedBody('<html><body>hello</body></html>'), NotAFeedError);
    assert.throws(() => parseFeedBody('definitely not a feed'), NotAFeedError);
    assert.throws(() => parseFeedBody(''), NotAFeedError);
  });

  it('reads RSS channel and item categories and iTunes categories with subcategories', () => {
    const feed = parseFeedBody(`<?xml version="1.0"?>
      <rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
        <channel><title>T</title><link>https://e.com</link><description>D</description>
          <itunes:image href="https://e.com/cover.jpg"/>
          <category>Technology</category>
          <itunes:category text="Science"><itunes:category text="Astronomy"/></itunes:category>
          <itunes:category text="Society &amp; Culture"/>
          <item><title>One</title><category>Space</category><category>Rockets</category></item>
          <item><title>Two</title></item>
        </channel></rss>`);
    assert.strictEqual(feed.image, 'https://e.com/cover.jpg');
    assert.deepStrictEqual(feed.categories, ['Technology', 'Science', 'Astronomy', 'Society & Culture']);
    assert.deepStrictEqual(feed.items[0]?.categories, ['Space', 'Rockets']);
    assert.deepStrictEqual(feed.items[1]?.categories, []);
  });

  it('reads Atom categories, preferring the label over the term', () => {
    const feed = parseFeedBody(`<?xml version="1.0"?>
      <feed xmlns="http://www.w3.org/2005/Atom"><title>T</title><id>x</id><updated>2024-01-01T00:00:00Z</updated>
        <category term="tech"/>
        <category term="sci" label="Science"/>
        <entry><title>One</title><id>1</id><updated>2024-01-01T00:00:00Z</updated>
          <category term="python"/><category term="ml" label="Machine Learning"/></entry>
      </feed>`);
    assert.deepStrictEqual(feed.categories, ['tech', 'Science']);
    assert.deepStrictEqual(feed.items[0]?.categories, ['python', 'Machine Learning']);
  });

  it('reads JSON Feed item tags', () => {
    const feed = parseFeedBody(
      JSON.stringify({
        version: 'https://jsonfeed.org/version/1.1',
        title: 'T',
        items: [
          { id: '1', content_text: 'x', tags: ['a', 'b'] },
          { id: '2', content_text: 'y' },
        ],
      }),
    );
    assert.deepStrictEqual(feed.items[0]?.categories, ['a', 'b']);
    assert.deepStrictEqual(feed.items[1]?.categories, []);
  });
});
