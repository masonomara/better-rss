import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BACKFILL_WINDOW_MS, parseDate, sortAt } from '@better-rss/core/dates.ts';

const now = new Date('2026-11-20T12:00:00Z');

describe('parseDate', () => {
  it('parses RFC 822 with named zones and ISO 8601', () => {
    assert.strictEqual(parseDate('Mon, 15 Jan 2024 12:00:00 EST')?.toISOString(), '2024-01-15T17:00:00.000Z');
    assert.strictEqual(parseDate('2024-01-15T12:00:00Z')?.toISOString(), '2024-01-15T12:00:00.000Z');
    assert.strictEqual(parseDate('2024-01-15T12:00:00+02:00')?.toISOString(), '2024-01-15T10:00:00.000Z');
  });
  it('accepts Date input', () => {
    assert.strictEqual(parseDate(new Date('2024-01-15T12:00:00Z'))?.toISOString(), '2024-01-15T12:00:00.000Z');
  });
  it('returns null for garbage and placeholder dates', () => {
    assert.strictEqual(parseDate('Tuesday'), null);
    assert.strictEqual(parseDate('Thu, 01 Jan 1970 00:00:00 GMT'), null);
    assert.strictEqual(parseDate(''), null);
    assert.strictEqual(parseDate(undefined), null);
  });
});

describe('sortAt', () => {
  it('uses arrival time for late fetches', () => {
    assert.deepStrictEqual(sortAt(new Date('2026-11-20T06:00:00Z'), now), now);
  });
  it('clamps future-dated items to arrival', () => {
    assert.deepStrictEqual(sortAt(new Date('2099-01-01T00:00:00Z'), now), now);
  });
  it('uses arrival when there is no date', () => {
    assert.deepStrictEqual(sortAt(null, now), now);
  });
  it('keeps the publish date for a back catalog', () => {
    const old = new Date('2019-03-01T00:00:00Z');
    assert.deepStrictEqual(sortAt(old, now), old);
  });
  it('switches at the window boundary', () => {
    const edge = new Date(now.getTime() - BACKFILL_WINDOW_MS);
    assert.deepStrictEqual(sortAt(edge, now), now);
    const justOlder = new Date(edge.getTime() - 1);
    assert.deepStrictEqual(sortAt(justOlder, now), justOlder);
  });
  it('reproduces least(coalesce(published, first_seen), first_seen) with a zero window', () => {
    const offsets = [-10 * 86_400_000, -86_400_000, -1000, 0, 1000, 86_400_000, 10 * 86_400_000];
    for (const offset of offsets) {
      const published = new Date(now.getTime() + offset);
      const expected = new Date(Math.min(published.getTime(), now.getTime()));
      assert.deepStrictEqual(sortAt(published, now, 0), expected);
    }
    assert.deepStrictEqual(sortAt(null, now, 0), now);
  });
});
