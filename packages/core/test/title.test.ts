import { describe, expect, it } from 'vitest';
import { cleanFeedTitle, displaySection } from '@better-rss/core/title.ts';

describe('cleanFeedTitle', () => {
  it.each([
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
  ])('%s', (raw, site, publication, section) => {
    expect(cleanFeedTitle(raw, site)).toEqual({ publication, section });
  });

  it('splits colon titles at the first segment (recorded behavior)', () => {
    expect(cleanFeedTitle('Star Wars: News', 'https://starwars.com')).toEqual({
      publication: 'Star Wars',
      section: 'News',
    });
  });
});

describe('displaySection', () => {
  it('keeps a section of four words or fewer', () => {
    expect(displaySection('Most Popular')).toBe('Most Popular');
    expect(displaySection('Latest science news stories')).toBe('Latest science news stories');
  });

  it('hides a tagline of five words or more', () => {
    expect(displaySection('Breaking News, World News and Video from Al Jazeera')).toBeNull();
    expect(displaySection('latest science and technology news stories')).toBeNull();
  });

  it('passes null and blank sections through as null', () => {
    expect(displaySection(null)).toBeNull();
    expect(displaySection('')).toBeNull();
  });

  it('counts words across extra whitespace', () => {
    expect(displaySection('  Top   Stories  ')).toBe('  Top   Stories  ');
  });
});
