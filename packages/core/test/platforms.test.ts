import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { directFeedUrl, pageFeedCandidates } from '../src/platforms.ts';

const CHANNEL = 'UCHnyfMqiRRG1u-2MsSQLbXA';
const channelFeed = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`;

describe('directFeedUrl', () => {
  for (const [input, expected] of [
    [`https://www.youtube.com/channel/${CHANNEL}`, channelFeed],
    [`https://m.youtube.com/channel/${CHANNEL}/videos`, channelFeed],
    ['https://www.youtube.com/playlist?list=PL123', 'https://www.youtube.com/feeds/videos.xml?playlist_id=PL123'],
    ['https://www.reddit.com/r/programming/', 'https://www.reddit.com/r/programming/.rss'],
    ['https://old.reddit.com/r/technology/top', 'https://www.reddit.com/r/technology/.rss'],
    ['https://reddit.com/user/spez', 'https://www.reddit.com/user/spez/.rss'],
    ['https://astralcodexten.substack.com/p/some-post', 'https://astralcodexten.substack.com/feed'],
    ['https://substack.com/@someone', 'https://someone.substack.com/feed'],
  ] as const) {
    it(`${input} → ${expected}`, () => assert.strictEqual(directFeedUrl(input), expected));
  }

  for (const input of [
    'https://www.youtube.com/@veritasium',
    'https://www.reddit.com/r/programming/.rss',
    'https://www.reddit.com/',
    'https://example.com/channel/abc',
    'https://substack.com/',
    'not a url',
    '',
  ]) {
    it(`leaves ${input} alone`, () => assert.strictEqual(directFeedUrl(input), null));
  }
});

describe('pageFeedCandidates', () => {
  const page = readFileSync(new URL('../fixtures/pages/youtube-handle.html', import.meta.url), 'utf8');

  it('finds the channel feed on a handle page', () => {
    assert.deepStrictEqual(pageFeedCandidates('https://www.youtube.com/@veritasium', page), [channelFeed]);
  });
  it('falls back to the canonical link', () => {
    const html = `<link rel="canonical" href="https://www.youtube.com/channel/${CHANNEL}">`;
    assert.deepStrictEqual(pageFeedCandidates('https://youtube.com/@x', html), [channelFeed]);
  });
  it('ignores other sites and pages without an id', () => {
    assert.deepStrictEqual(pageFeedCandidates('https://example.com/', page), []);
    assert.deepStrictEqual(pageFeedCandidates('https://www.youtube.com/@x', '<html></html>'), []);
  });
});
