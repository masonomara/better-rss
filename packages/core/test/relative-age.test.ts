import { describe, expect, it } from 'vitest';
import { relativeAge } from '@better-rss/core/relative-age.ts';

const now = new Date('2026-11-20T12:00:00Z');
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);
const DAY = 86_400;

describe('relativeAge', () => {
  it.each([
    [0, 'Just now'],
    [59, 'Just now'],
    [60, '1m'],
    [59 * 60, '59m'],
    [60 * 60, '1h'],
    [23 * 3600, '23h'],
    [24 * 3600, '1d'],
    [6 * DAY, '6d'],
    [7 * DAY, '1w'],
    [29 * DAY, '4w'],
    [30 * DAY, '1mo'],
    [364 * DAY, '12mo'],
    [365 * DAY, '1y'],
    [800 * DAY, '2y'],
  ])('%is -> %s', (seconds, expected) => {
    expect(relativeAge(ago(seconds), now)).toBe(expected);
  });
  it('treats future dates as just now', () => {
    expect(relativeAge(new Date(now.getTime() + 5000), now)).toBe('Just now');
  });
});
