import { describe, expect, it } from 'vitest';
import { BACKFILL_WINDOW_MS, parseDate, sortAt } from '@better-rss/core/dates.ts';

const now = new Date('2026-11-20T12:00:00Z');

describe('parseDate', () => {
  it('parses RFC 822 with named zones and ISO 8601', () => {
    expect(parseDate('Mon, 15 Jan 2024 12:00:00 EST')?.toISOString()).toBe('2024-01-15T17:00:00.000Z');
    expect(parseDate('2024-01-15T12:00:00Z')?.toISOString()).toBe('2024-01-15T12:00:00.000Z');
    expect(parseDate('2024-01-15T12:00:00+02:00')?.toISOString()).toBe('2024-01-15T10:00:00.000Z');
  });
  it('accepts Date input', () => {
    expect(parseDate(new Date('2024-01-15T12:00:00Z'))?.toISOString()).toBe('2024-01-15T12:00:00.000Z');
  });
  it('returns null for garbage and placeholder dates', () => {
    expect(parseDate('Tuesday')).toBeNull();
    expect(parseDate('Thu, 01 Jan 1970 00:00:00 GMT')).toBeNull();
    expect(parseDate('')).toBeNull();
    expect(parseDate(undefined)).toBeNull();
  });
});

describe('sortAt', () => {
  it('uses arrival time for late fetches', () => {
    expect(sortAt(new Date('2026-11-20T06:00:00Z'), now)).toEqual(now);
  });
  it('clamps future-dated items to arrival', () => {
    expect(sortAt(new Date('2099-01-01T00:00:00Z'), now)).toEqual(now);
  });
  it('uses arrival when there is no date', () => {
    expect(sortAt(null, now)).toEqual(now);
  });
  it('keeps the publish date for a back catalog', () => {
    const old = new Date('2019-03-01T00:00:00Z');
    expect(sortAt(old, now)).toEqual(old);
  });
  it('switches at the window boundary', () => {
    const edge = new Date(now.getTime() - BACKFILL_WINDOW_MS);
    expect(sortAt(edge, now)).toEqual(now);
    const justOlder = new Date(edge.getTime() - 1);
    expect(sortAt(justOlder, now)).toEqual(justOlder);
  });
  it('reproduces least(coalesce(published, first_seen), first_seen) with a zero window', () => {
    const offsets = [-10 * 86_400_000, -86_400_000, -1000, 0, 1000, 86_400_000, 10 * 86_400_000];
    for (const offset of offsets) {
      const published = new Date(now.getTime() + offset);
      const expected = new Date(Math.min(published.getTime(), now.getTime()));
      expect(sortAt(published, now, 0)).toEqual(expected);
    }
    expect(sortAt(null, now, 0)).toEqual(now);
  });
});
