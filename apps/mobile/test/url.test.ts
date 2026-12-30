import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PRIVATE_URLS, PUBLIC_URLS } from '../../../server/test/url-cases.ts';
import { isPrivateFeedUrl } from '../src/lib/url.ts';

// The app has its own copy of the server's check. These fail if the two stop agreeing on a listed URL.
describe('mobile isPrivateFeedUrl matches the server cases', () => {
  for (const url of PRIVATE_URLS) {
    it(`flags private URL: ${url}`, () => assert.strictEqual(isPrivateFeedUrl(url), true));
  }
  for (const url of PUBLIC_URLS) {
    it(`allows public or empty URL: ${url || '(empty)'}`, () => assert.strictEqual(isPrivateFeedUrl(url), false));
  }
});
