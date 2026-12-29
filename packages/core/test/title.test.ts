import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cleanFeedTitle } from '@better-rss/core/title.ts';

describe('cleanFeedTitle', () => {
  for (const [raw, site, publication, section] of [
    ['newyorktimes.com | New York Times | RSS Feeds | Most Popular', 'https://www.newyorktimes.com', 'New York Times', 'Most Popular'],
    ['The Verge - All Posts', 'https://www.theverge.com', 'The Verge', 'All Posts'],
    ['Daring Fireball', 'https://daringfireball.net', 'Daring Fireball', null],
    ['RSS', 'https://example.com', 'example.com', null],
    ['RSS Feed', 'https://example.com', 'example.com', null],
    ['Atom XHTML', 'https://atom.example', 'Atom XHTML', null],
    ['Feed Me Weekly', 'https://feedme.example', 'Feed Me Weekly', null],
    ['example.com | Feed', 'https://example.com', 'example.com', null],
    ['Blog – Jane Doe', 'https://janedoe.com', 'Jane Doe', 'Blog'],
    ['WSJ.com: World News', 'https://www.wsj.com/news/world', 'WSJ.com', 'World News'],
    ['Phys.org - latest science and technology news stories', 'https://phys.org/', 'Phys.org', 'latest science and technology news stories'],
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
