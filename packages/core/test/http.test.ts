import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { maxAgeSeconds, retryAfterSeconds } from '../src/http.ts';

describe('maxAgeSeconds', () => {
  it('reads max-age among other directives', () => {
    assert.strictEqual(maxAgeSeconds('public, max-age=600'), 600);
    assert.strictEqual(maxAgeSeconds('max-age=60, must-revalidate'), 60);
    assert.strictEqual(maxAgeSeconds('public, s-maxage=900, max-age=30'), 30);
  });
  it('is null without max-age', () => {
    assert.strictEqual(maxAgeSeconds('no-cache'), null);
    assert.strictEqual(maxAgeSeconds('s-maxage=900'), null);
    assert.strictEqual(maxAgeSeconds(null), null);
  });
});

describe('retryAfterSeconds', () => {
  const now = new Date('2026-11-23T12:00:00Z');
  it('reads seconds', () => assert.strictEqual(retryAfterSeconds('120', now), 120));
  it('reads an HTTP date', () => assert.strictEqual(retryAfterSeconds('Mon, 23 Nov 2026 12:05:00 GMT', now), 300));
  it('clamps a date in the past to zero', () => assert.strictEqual(retryAfterSeconds('Mon, 23 Nov 2026 11:00:00 GMT', now), 0));
  it('is null for garbage or nothing', () => {
    assert.strictEqual(retryAfterSeconds('soon', now), null);
    assert.strictEqual(retryAfterSeconds(null, now), null);
    assert.strictEqual(retryAfterSeconds('', now), null);
  });
});
