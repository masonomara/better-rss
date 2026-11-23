import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { directFeedUrl, pageFeedCandidates } from '../src/platforms.ts';

const CHANNEL = 'UCHnyfMqiRRG1u-2MsSQLbXA';
const channelFeed = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`;

describe('directFeedUrl', () => {
  it.each([
    [`https://www.youtube.com/channel/${CHANNEL}`, channelFeed],
    [`https://m.youtube.com/channel/${CHANNEL}/videos`, channelFeed],
    ['https://www.youtube.com/playlist?list=PL123', 'https://www.youtube.com/feeds/videos.xml?playlist_id=PL123'],
    ['https://www.reddit.com/r/programming/', 'https://www.reddit.com/r/programming/.rss'],
    ['https://old.reddit.com/r/technology/top', 'https://www.reddit.com/r/technology/.rss'],
    ['https://reddit.com/user/spez', 'https://www.reddit.com/user/spez/.rss'],
    ['https://astralcodexten.substack.com/p/some-post', 'https://astralcodexten.substack.com/feed'],
    ['https://substack.com/@someone', 'https://someone.substack.com/feed'],
  ])('%s → %s', (input, expected) => expect(directFeedUrl(input)).toBe(expected));

  it.each([
    'https://www.youtube.com/@veritasium',
    'https://www.reddit.com/r/programming/.rss',
    'https://www.reddit.com/',
    'https://example.com/channel/abc',
    'https://substack.com/',
    'not a url',
    '',
  ])('leaves %s alone', (input) => expect(directFeedUrl(input)).toBeNull());
});

describe('pageFeedCandidates', () => {
  const page = readFileSync(new URL('../fixtures/pages/youtube-handle.html', import.meta.url), 'utf8');

  it('finds the channel feed on a handle page', () => {
    expect(pageFeedCandidates('https://www.youtube.com/@veritasium', page)).toEqual([channelFeed]);
  });
  it('falls back to the canonical link', () => {
    const html = `<link rel="canonical" href="https://www.youtube.com/channel/${CHANNEL}">`;
    expect(pageFeedCandidates('https://youtube.com/@x', html)).toEqual([channelFeed]);
  });
  it('ignores other sites and pages without an id', () => {
    expect(pageFeedCandidates('https://example.com/', page)).toEqual([]);
    expect(pageFeedCandidates('https://www.youtube.com/@x', '<html></html>')).toEqual([]);
  });
});
