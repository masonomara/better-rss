import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { needsExtraction, plainText, truncate, wordCount } from '@better-rss/core/text.ts';

describe('plainText', () => {
  it('decodes numeric and named entities once', () => {
    assert.strictEqual(plainText('Ben &amp; Jerry&#8217;s'), 'Ben & Jerry’s');
  });
  it('separates block elements with a space', () => {
    assert.strictEqual(plainText('<p>a</p><p>b</p>'), 'a b');
  });
  it('drops script and style content', () => {
    assert.strictEqual(plainText('hi<script>alert(1)</script><style>p{}</style>'), 'hi');
  });
  it('documents the known loss for literal markup in decoded titles', () => {
    assert.strictEqual(plainText('Using <div>'), 'Using');
    assert.strictEqual(plainText('Using &lt;div&gt;'), 'Using <div>');
  });
  it('handles empty input', () => {
    assert.strictEqual(plainText(undefined), '');
    assert.strictEqual(plainText(null), '');
  });
});

describe('truncate', () => {
  it('cuts at a word boundary with an ellipsis', () => {
    assert.strictEqual(truncate('one two three four', 10), 'one two…');
    assert.strictEqual(truncate('short', 10), 'short');
  });
});

describe('wordCount', () => {
  it('counts CJK text at two characters per word', () => {
    assert.strictEqual(wordCount('<p>' + '愛'.repeat(100) + '</p>'), 50);
    assert.strictEqual(wordCount('<p>hello 世界こんにちは world</p>'), 2 + 4);
  });
});

describe('needsExtraction', () => {
  const words = (n: number) => `<p>${Array.from({ length: n }, () => 'w').join(' ')}</p>`;
  it('flips at 150 words', () => {
    assert.strictEqual(wordCount(words(149)), 149);
    assert.strictEqual(needsExtraction(words(149)), true);
    assert.strictEqual(needsExtraction(words(150)), false);
    assert.strictEqual(needsExtraction(null), true);
  });
});
