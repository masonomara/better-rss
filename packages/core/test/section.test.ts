import { describe, expect, it } from 'vitest';
import { displaySection } from '@better-rss/core/section.ts';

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
