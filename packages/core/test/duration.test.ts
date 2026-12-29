import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatDuration, parseIsoDuration, spokenDuration, youtubeVideoId } from '../src/duration.ts';

describe('parseIsoDuration', () => {
  for (const [value, seconds] of [
    ['PT4M13S', 253],
    ['PT1H2M3S', 3723],
    ['P1DT1S', 86401],
    ['P0D', 0],
    ['PT45S', 45],
  ] as const) {
    it(`${value} → ${seconds}`, () => assert.strictEqual(parseIsoDuration(value), seconds));
  }

  for (const value of ['PT', 'P', '4:13', '']) {
    it(`rejects ${value}`, () => assert.strictEqual(parseIsoDuration(value), null));
  }
});

describe('formatDuration', () => {
  for (const [seconds, text] of [
    [253, '4:13'],
    [3723, '1:02:03'],
    [45, '0:45'],
    [3600, '1:00:00'],
  ] as const) {
    it(`${seconds} → ${text}`, () => assert.strictEqual(formatDuration(seconds), text));
  }
});

describe('spokenDuration', () => {
  it('reads minutes and seconds', () => assert.strictEqual(spokenDuration(253), '4 minutes 13 seconds'));
  it('reads singular units', () => assert.strictEqual(spokenDuration(3661), '1 hour 1 minute 1 second'));
});

describe('youtubeVideoId', () => {
  for (const [url, id] of [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=abc', 'abc'],
    ['https://youtu.be/abc', 'abc'],
    ['https://www.youtube.com/shorts/xyz', 'xyz'],
    ['https://example.com/watch?v=abc', null],
    ['not a url', null],
  ] as const) {
    it(`${url}`, () => assert.strictEqual(youtubeVideoId(url), id));
  }
});
