import { describe, expect, it } from 'vitest';
import { formatDuration, parseIsoDuration, spokenDuration, youtubeVideoId } from '../src/duration.ts';

describe('parseIsoDuration', () => {
  it.each([
    ['PT4M13S', 253],
    ['PT1H2M3S', 3723],
    ['P1DT1S', 86401],
    ['P0D', 0],
    ['PT45S', 45],
  ])('%s → %d', (value, seconds) => expect(parseIsoDuration(value)).toBe(seconds));

  it.each(['PT', 'P', '4:13', ''])('rejects %s', (value) => expect(parseIsoDuration(value)).toBeNull());
});

describe('formatDuration', () => {
  it.each([
    [253, '4:13'],
    [3723, '1:02:03'],
    [45, '0:45'],
    [3600, '1:00:00'],
  ])('%d → %s', (seconds, text) => expect(formatDuration(seconds)).toBe(text));
});

describe('spokenDuration', () => {
  it('reads minutes and seconds', () => expect(spokenDuration(253)).toBe('4 minutes 13 seconds'));
  it('reads singular units', () => expect(spokenDuration(3661)).toBe('1 hour 1 minute 1 second'));
});

describe('youtubeVideoId', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=abc', 'abc'],
    ['https://youtu.be/abc', 'abc'],
    ['https://www.youtube.com/shorts/xyz', 'xyz'],
    ['https://example.com/watch?v=abc', null],
    ['not a url', null],
  ])('%s', (url, id) => expect(youtubeVideoId(url)).toBe(id));
});
