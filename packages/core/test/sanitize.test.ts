import { describe, expect, it } from 'vitest';
import { sanitizeContent } from '@better-rss/core/sanitize.ts';

const base = 'https://example.com/post/1';

describe('sanitizeContent', () => {
  it('removes scripts, handlers and javascript links', () => {
    const { html } = sanitizeContent(
      '<p onclick="x()">a</p><script>alert(1)</script><a href="javascript:alert(1)">b</a><img src="https://e.com/a.png" onerror="x()">',
      base,
    );
    expect(html).not.toMatch(/<script|onclick|onerror|javascript:/i);
  });
  it('makes relative links and images absolute', () => {
    const { html, firstImage } = sanitizeContent('<a href="/x">x</a><img src="a.png">', base);
    expect(html).toContain('href="https://example.com/x"');
    expect(html).toContain('src="https://example.com/post/a.png"');
    expect(firstImage).toBe('https://example.com/post/a.png');
  });
  it('falls back to data-src', () => {
    expect(sanitizeContent('<img data-src="/lazy.png">', base).firstImage).toBe('https://example.com/lazy.png');
  });
  it('drops tracking pixels and never picks them as the first image', () => {
    const { html, firstImage } = sanitizeContent(
      '<img src="https://t.com/p.gif" width="1" height="1"><img src="https://e.com/real.png">',
      base,
    );
    expect(html).not.toContain('p.gif');
    expect(firstImage).toBe('https://e.com/real.png');
  });
  it('keeps only allow-listed iframe hosts', () => {
    const { html } = sanitizeContent(
      '<iframe src="https://www.youtube.com/embed/x"></iframe><iframe src="https://evil.test/x"></iframe>',
      base,
    );
    expect(html).toContain('youtube.com');
    expect(html).not.toContain('evil.test');
  });
  it('preserves tables, code and footnote ids', () => {
    const { html } = sanitizeContent(
      '<table><tr><td colspan="2">c</td></tr></table><pre><code>x</code></pre><sup id="fnref1">1</sup>',
      base,
    );
    expect(html).toContain('<table>');
    expect(html).toContain('colspan="2"');
    expect(html).toContain('<code>x</code>');
    expect(html).toContain('id="fnref1"');
  });
});
