import { describe, expect, it } from 'vitest';
import { needsExtraction, plainText, truncate, wordCount } from '@better-rss/core/text.ts';

describe('plainText', () => {
  it('decodes numeric and named entities once', () => {
    expect(plainText('Ben &amp; Jerry&#8217;s')).toBe('Ben & Jerry’s');
  });
  it('separates block elements with a space', () => {
    expect(plainText('<p>a</p><p>b</p>')).toBe('a b');
  });
  it('drops script and style content', () => {
    expect(plainText('hi<script>alert(1)</script><style>p{}</style>')).toBe('hi');
  });
  it('documents the known loss for literal markup in decoded titles', () => {
    expect(plainText('Using <div>')).toBe('Using');
    expect(plainText('Using &lt;div&gt;')).toBe('Using <div>');
  });
  it('handles empty input', () => {
    expect(plainText(undefined)).toBe('');
    expect(plainText(null)).toBe('');
  });
});

describe('truncate', () => {
  it('cuts at a word boundary with an ellipsis', () => {
    expect(truncate('one two three four', 10)).toBe('one two…');
    expect(truncate('short', 10)).toBe('short');
  });
});

describe('wordCount', () => {
  it('counts CJK text at two characters per word', () => {
    expect(wordCount('<p>' + '愛'.repeat(100) + '</p>')).toBe(50);
    expect(wordCount('<p>hello 世界こんにちは world</p>')).toBe(2 + 4);
  });
});

describe('needsExtraction', () => {
  const words = (n: number) => `<p>${Array.from({ length: n }, () => 'w').join(' ')}</p>`;
  it('flips at 150 words', () => {
    expect(wordCount(words(149))).toBe(149);
    expect(needsExtraction(words(149))).toBe(true);
    expect(needsExtraction(words(150))).toBe(false);
    expect(needsExtraction(null)).toBe(true);
  });
});
