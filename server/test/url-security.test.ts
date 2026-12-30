import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { absoluteUrl, isPrivateFeedUrl, normalizeUrl } from '../src/url.ts';

describe('url security invariants', () => {
  it('rejects non-http(s) URLs and strips credentials in normalizeUrl', () => {
    assert.strictEqual(normalizeUrl('javascript:alert(1)'), null);
    assert.strictEqual(normalizeUrl('ftp://example.com/x'), null);
    assert.strictEqual(normalizeUrl('https://user:pw@example.com/a'), 'https://example.com/a');
  });

  it('rejects non-http(s) schemes in absoluteUrl', () => {
    assert.strictEqual(absoluteUrl('javascript:alert(1)', 'https://example.com'), null);
  });
});

describe('isPrivateFeedUrl', () => {
  const positives = [
    'https://news.substack.com/feed/private/abcdef123456',
    'https://www.patreon.com/rss/creator?auth=xyz123',
    'https://patreon.com/rss/creator',
    'https://show.memberfulcontent.com/rss/12345',
    'https://feeds.supercast.com/feeds/secret-slug',
    'https://show.supportingcast.fm/rss',
    'https://feeds.glow.fm/feed/abc',
    'https://access.acast.com/rss/my-show',
    'https://example.com/feed/private',
    'https://example.com/private/rss.xml',
    'https://example.com/feed?token=abc',
    'https://example.com/feed?key=abc',
    'https://example.com/feed?auth=abc',
    'https://example.com/feed?secret=abc',
    'https://example.com/feed?sig=abc',
    'https://example.com/feed?signature=abc',
    'https://example.com/feed?password=abc',
    'https://example.com/feed?passwd=abc',
    'https://example.com/feed?pwd=abc',
    'https://example.com/feed?apikey=abc',
    'https://example.com/feed?api_key=abc',
    'https://example.com/feed?access_token=abc',
    'https://example.com/feed?private_token=abc',
    'https://example.com/feed?auth_token=abc',
    'https://example.com/feed?feed_token=abc',
    'https://example.com/feed?jwt=eyJhbGciOiJIUzI1NiJ9',
    'https://user:pass@example.com/feed',
    'feed://user:pass@example.com/rss',
    'feed:https://news.substack.com/feed/private/xyz',
  ];

  const negatives = [
    'https://example.com/feeds/550e8400-e29b-41d4-a716-446655440000.xml',
    'https://podcast.customdomain.org/rss/a1b2c3d4e5f60718293a4b5c6d7e8f90',
    'https://www.youtube.com/feeds/videos.xml?channel_id=UC_x5XG1OV2P6uZZ5FSM9Ttw',
    'https://www.youtube.com/feeds/videos.xml?playlist_id=PL123456',
    'https://feeds.simplecast.com/54nAGcIl',
    'https://feeds.megaphone.fm/vergecast',
    'https://stratechery.substack.com/feed',
    'https://www.reddit.com/r/programming/.rss',
    'https://github.com/nodejs/node/releases.atom',
    'https://marginalrevolution.com/feed?utm_source=rss&utm_medium=feed',
    'https://www.ycombinator.com/blog/rss/',
    'https://news.ycombinator.com/rss',
    'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml',
    'https://www.theverge.com/rss/index.xml',
    'https://example.com/feed?token=',
    'https://example.com/feed?token=%20',
    '',
    'not a url :::',
  ];

  for (const url of positives) {
    it(`flags private URL: ${url}`, () => {
      assert.strictEqual(isPrivateFeedUrl(url), true);
    });
  }

  for (const url of negatives) {
    it(`allows public or empty URL: ${url || '(empty)'}`, () => {
      assert.strictEqual(isPrivateFeedUrl(url), false);
    });
  }
});
