import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { absoluteUrl, normalizeUrl } from '../src/url.ts';

describe('url security invariants', () => {
  it('rejects non-http(s) URLs and strips credentials in normalizeUrl', () => {
    assert.strictEqual(normalizeUrl('javascript:alert(1)'), null);
    assert.strictEqual(normalizeUrl('ftp://example.com/x'), null);
    assert.strictEqual(normalizeUrl('https://user:pw@example.com/a'), 'https://example.com/a');
  });

  it('rejects non-http(s) schemes in absoluteUrl', () => {
    assert.strictEqual(absoluteUrl('javascript:alert(1)', 'https://example.com'), null);
  });
});
