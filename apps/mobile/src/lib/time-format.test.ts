import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatDuration, relativeAge, spokenDuration, spokenUnit } from './time-format.ts';

describe('formatDuration', () => {
  it('shows minutes and seconds, adding hours only when needed', () => {
    assert.strictEqual(formatDuration(0), '0:00');
    assert.strictEqual(formatDuration(5), '0:05');
    assert.strictEqual(formatDuration(65.9), '1:05');
    assert.strictEqual(formatDuration(3599), '59:59');
    assert.strictEqual(formatDuration(3600), '1:00:00');
    assert.strictEqual(formatDuration(3723), '1:02:03');
  });
});

describe('spokenDuration', () => {
  it('names each non-zero unit', () => {
    assert.strictEqual(spokenDuration(0), '0 seconds');
    assert.strictEqual(spokenDuration(1), '1 second');
    assert.strictEqual(spokenDuration(60), '1 minute');
    assert.strictEqual(spokenDuration(3723), '1 hour 2 minutes 3 seconds');
    assert.strictEqual(spokenDuration(7200), '2 hours');
  });

  it('pluralises with spokenUnit', () => {
    assert.strictEqual(spokenUnit(1, 'point'), '1 point');
    assert.strictEqual(spokenUnit(2, 'point'), '2 points');
  });
});

describe('relativeAge', () => {
  const now = new Date('2026-03-01T12:00:00Z');
  const ago = (seconds: number) => relativeAge(new Date(now.getTime() - seconds * 1000), now);
  const MIN = 60;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  it('says "Just now" under a minute, and for future dates', () => {
    assert.strictEqual(ago(59), 'Just now');
    assert.strictEqual(ago(-3600), 'Just now');
  });

  it('uses the largest whole unit', () => {
    assert.strictEqual(ago(MIN), '1m');
    assert.strictEqual(ago(59 * MIN), '59m');
    assert.strictEqual(ago(HOUR), '1h');
    assert.strictEqual(ago(23 * HOUR), '23h');
    assert.strictEqual(ago(DAY), '1d');
    assert.strictEqual(ago(6 * DAY), '6d');
    assert.strictEqual(ago(7 * DAY), '1w');
    assert.strictEqual(ago(29 * DAY), '4w');
    assert.strictEqual(ago(30 * DAY), '1mo');
    assert.strictEqual(ago(364 * DAY), '12mo');
    assert.strictEqual(ago(365 * DAY), '1y');
    assert.strictEqual(ago(800 * DAY), '2y');
  });
});
