import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { displaySection } from '@better-rss/core/section.ts';

describe('displaySection', () => {
  it('keeps a section of four words or fewer', () => {
    assert.strictEqual(displaySection('Most Popular'), 'Most Popular');
    assert.strictEqual(displaySection('Latest science news stories'), 'Latest science news stories');
  });

  it('hides a tagline of five words or more', () => {
    assert.strictEqual(displaySection('Breaking News, World News and Video from Al Jazeera'), null);
    assert.strictEqual(displaySection('latest science and technology news stories'), null);
  });

  it('passes null and blank sections through as null', () => {
    assert.strictEqual(displaySection(null), null);
    assert.strictEqual(displaySection(''), null);
  });

  it('counts words across extra whitespace', () => {
    assert.strictEqual(displaySection('  Top   Stories  '), '  Top   Stories  ');
  });
});
