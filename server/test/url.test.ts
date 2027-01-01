import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { absoluteUrl, isPrivateFeedUrl, normalizeUrl } from '@better-rss/server/url.ts';
import { PRIVATE_URLS, PUBLIC_URLS } from './url-cases.ts';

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

describe('isPrivateFeedUrl', () => {
  for (const url of PRIVATE_URLS) {
    it(`flags private URL: ${url}`, () => {
      assert.strictEqual(isPrivateFeedUrl(url), true);
    });
  }

  for (const url of PUBLIC_URLS) {
    it(`allows public or empty URL: ${url || '(empty)'}`, () => {
      assert.strictEqual(isPrivateFeedUrl(url), false);
    });
  }
});
