import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { needsExtraction, plainText, sanitizeContent, truncate, wordCount } from '@better-rss/server/sanitize.ts';

const base = 'https://example.com/post/1';

describe('sanitizeContent', () => {
  it('removes scripts, styles, handlers and javascript links', () => {
    const { html } = sanitizeContent(
      '<p onclick="x()">a</p><script>alert(1)</script><style>body{display:none}</style><a href="javascript:alert(1)">b</a><img src="https://e.com/a.png" onerror="x()">',
      base,
    );
    assert.doesNotMatch(html, /<script|<style|display:none|onclick|onerror|javascript:/i);
  });
  it('keeps escaped markup inert instead of double-decoding it into live tags', () => {
    const { html } = sanitizeContent('&lt;script&gt;alert(1)&lt;/script&gt;', base);
    assert.doesNotMatch(html, /<script/i);
    assert.ok(html.includes('&lt;script&gt;'));
  });
  it('makes relative links and images absolute', () => {
    const { html, firstImage } = sanitizeContent('<a href="/x">x</a><img src="a.png">', base);
    assert.ok(html.includes('href="https://example.com/x"'));
    assert.ok(html.includes('src="https://example.com/post/a.png"'));
    assert.strictEqual(firstImage, 'https://example.com/post/a.png');
  });
  it('falls back to data-src', () => {
    assert.strictEqual(sanitizeContent('<img data-src="/lazy.png">', base).firstImage, 'https://example.com/lazy.png');
  });
  it('drops tracking pixels and never picks them as the first image', () => {
    const { html, firstImage } = sanitizeContent(
      '<img src="https://t.com/p.gif" width="1" height="1"><img src="https://e.com/real.png">',
      base,
    );
    assert.ok(!html.includes('p.gif'));
    assert.strictEqual(firstImage, 'https://e.com/real.png');
  });
  it('keeps only allow-listed iframe hosts', () => {
    const { html } = sanitizeContent(
      '<iframe src="https://www.youtube.com/embed/x"></iframe><iframe src="https://evil.test/x"></iframe>',
      base,
    );
    assert.ok(html.includes('youtube.com'));
    assert.ok(!html.includes('evil.test'));
  });
  it('preserves tables, code and footnote ids', () => {
    const { html } = sanitizeContent(
      '<table><tr><td colspan="2">c</td></tr></table><pre><code>x</code></pre><sup id="fnref1">1</sup>',
      base,
    );
    assert.ok(html.includes('<table>'));
    assert.ok(html.includes('colspan="2"'));
    assert.ok(html.includes('<code>x</code>'));
    assert.ok(html.includes('id="fnref1"'));
  });
});

describe('plainText', () => {
  it('decodes numeric and named entities once', () => {
    assert.strictEqual(plainText('Ben &amp; Jerry&#8217;s'), 'Ben & Jerry’s');
    assert.strictEqual(plainText('Ben &amp;amp; Jerry'), 'Ben &amp; Jerry');
    assert.strictEqual(plainText('&amp;lt;script&amp;gt;'), '&lt;script&gt;');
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
