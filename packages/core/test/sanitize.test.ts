import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sanitizeContent } from '@better-rss/core/sanitize.ts';

const base = 'https://example.com/post/1';

describe('sanitizeContent', () => {
  it('removes scripts, handlers and javascript links', () => {
    const { html } = sanitizeContent(
      '<p onclick="x()">a</p><script>alert(1)</script><a href="javascript:alert(1)">b</a><img src="https://e.com/a.png" onerror="x()">',
      base,
    );
    assert.doesNotMatch(html, /<script|onclick|onerror|javascript:/i);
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
