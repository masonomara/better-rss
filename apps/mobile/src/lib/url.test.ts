import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NORMALIZED_URLS, PRIVATE_URLS, PUBLIC_URLS } from '../../../../packages/feeds/test/url-cases.ts';
import { isPrivateFeedUrl, looksLikeUrl, normalizeUrl } from './url.ts';

// The app has its own copies of @better-rss/feeds' URL checks. These fail if the two stop agreeing on a listed URL.
describe('mobile normalizeUrl matches the server cases', () => {
  for (const [input, expected] of NORMALIZED_URLS) {
    it(`${JSON.stringify(input)} -> ${expected}`, () => assert.strictEqual(normalizeUrl(input), expected));
  }
});

describe('mobile isPrivateFeedUrl matches the server cases', () => {
  for (const url of PRIVATE_URLS) {
    it(`flags private URL: ${url}`, () => assert.strictEqual(isPrivateFeedUrl(url), true));
  }
  for (const url of PUBLIC_URLS) {
    it(`allows public or empty URL: ${url || '(empty)'}`, () => assert.strictEqual(isPrivateFeedUrl(url), false));
  }
});

// Explore treats the search box as a URL only when this is true; everything else is a search.
describe('looksLikeUrl', () => {
  const urls = [
    'example.com',
    '  example.com  ',
    'theverge.com/rss',
    'a.b.co.uk',
    'feed://example.com',
    'http://localhost:3000',
    'https://192.168.1.1/feed',
  ];
  const searches = [
    '',
    'news',
    'example',
    'example.c',
    'Ars Technica',
    'the verge',
    'localhost',
    '192.168.1.1',
    'https://intranet/feed',
    'mailto:a@b.com',
    'tel:123',
    'javascript:alert(1)',
  ];
  for (const text of urls)
    it(`treats ${JSON.stringify(text)} as a URL`, () => assert.strictEqual(looksLikeUrl(text), true));
  for (const text of searches) {
    it(`treats ${JSON.stringify(text)} as a search`, () => assert.strictEqual(looksLikeUrl(text), false));
  }
});
