import { describe, expect, it } from 'vitest';
import { maxAgeSeconds, retryAfterSeconds } from '../src/http.ts';

describe('maxAgeSeconds', () => {
  it('reads max-age among other directives', () => {
    expect(maxAgeSeconds('public, max-age=600')).toBe(600);
    expect(maxAgeSeconds('max-age=60, must-revalidate')).toBe(60);
    expect(maxAgeSeconds('public, s-maxage=900, max-age=30')).toBe(30);
  });
  it('is null without max-age', () => {
    expect(maxAgeSeconds('no-cache')).toBeNull();
    expect(maxAgeSeconds('s-maxage=900')).toBeNull();
    expect(maxAgeSeconds(null)).toBeNull();
  });
});

describe('retryAfterSeconds', () => {
  const now = new Date('2026-11-23T12:00:00Z');
  it('reads seconds', () => expect(retryAfterSeconds('120', now)).toBe(120));
  it('reads an HTTP date', () => expect(retryAfterSeconds('Mon, 23 Nov 2026 12:05:00 GMT', now)).toBe(300));
  it('clamps a date in the past to zero', () => expect(retryAfterSeconds('Mon, 23 Nov 2026 11:00:00 GMT', now)).toBe(0));
  it('is null for garbage or nothing', () => {
    expect(retryAfterSeconds('soon', now)).toBeNull();
    expect(retryAfterSeconds(null, now)).toBeNull();
    expect(retryAfterSeconds('', now)).toBeNull();
  });
});
