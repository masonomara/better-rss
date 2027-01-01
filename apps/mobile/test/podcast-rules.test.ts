import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  episodeLabel,
  fractionToSeconds,
  isPlayed,
  nextRate,
  RATES,
  remaining,
  resumeAt,
  shouldSave,
  stepTo,
} from '../src/lib/podcast-rules.ts';

describe('isPlayed', () => {
  it('is true within the last 30 s and false without a duration', () => {
    assert.strictEqual(isPlayed(570, 600), true);
    assert.strictEqual(isPlayed(569, 600), false);
    assert.strictEqual(isPlayed(600, null), false);
    assert.strictEqual(isPlayed(0, 0), false);
    assert.strictEqual(isPlayed(0, 20), false);
  });
});

describe('resumeAt', () => {
  it('starts new and played episodes from 0 and backs up 2 s otherwise', () => {
    assert.strictEqual(resumeAt(undefined, 600), 0);
    assert.strictEqual(resumeAt(590, 600), 0);
    assert.strictEqual(resumeAt(120, 600), 118);
    assert.strictEqual(resumeAt(1, 600), 0);
    assert.strictEqual(resumeAt(120, null), 118);
  });
});

describe('remaining', () => {
  it('never goes negative', () => {
    assert.strictEqual(remaining(100, 600), 500);
    assert.strictEqual(remaining(700, 600), 0);
  });
});

describe('shouldSave', () => {
  it('saves every 15 s while playing', () => {
    assert.strictEqual(shouldSave(null, { position: 3, playing: true, ended: false }), true);
    assert.strictEqual(shouldSave(100, { position: 114, playing: true, ended: false }), false);
    assert.strictEqual(shouldSave(100, { position: 115, playing: true, ended: false }), true);
    assert.strictEqual(shouldSave(100, { position: 40, playing: true, ended: false }), true);
  });
  it('saves on pause or end unless the position is unchanged', () => {
    assert.strictEqual(shouldSave(100, { position: 104, playing: false, ended: false }), true);
    assert.strictEqual(shouldSave(100, { position: 100.4, playing: false, ended: false }), false);
    assert.strictEqual(shouldSave(100, { position: 600, playing: true, ended: true }), true);
  });
});

describe('nextRate', () => {
  it('cycles through every rate and back to 1', () => {
    let rate = 1;
    const seen = [];
    for (let i = 0; i < RATES.length; i++) {
      rate = nextRate(rate);
      seen.push(rate);
    }
    assert.deepStrictEqual(seen, [1.25, 1.5, 1.75, 2, 0.75, 1]);
    assert.strictEqual(nextRate(3), 1);
  });
});

describe('fractionToSeconds', () => {
  it('clamps to [0, duration]', () => {
    assert.strictEqual(fractionToSeconds(0.5, 600), 300);
    assert.strictEqual(fractionToSeconds(-0.2, 600), 0);
    assert.strictEqual(fractionToSeconds(1.4, 600), 600);
    assert.strictEqual(fractionToSeconds(Number.NaN, 600), 0);
    assert.strictEqual(fractionToSeconds(0.5, 0), 0);
  });
});

describe('stepTo', () => {
  it('stays within [0, duration]', () => {
    assert.strictEqual(stepTo(100, 15, 600), 115);
    assert.strictEqual(stepTo(590, 15, 600), 600);
    assert.strictEqual(stepTo(10, -15, 600), 0);
  });
  it('steps forward while the duration is unknown', () => {
    assert.strictEqual(stepTo(100, 15, 0), 115);
    assert.strictEqual(stepTo(100, -15, 0), 85);
  });
});

describe('episodeLabel', () => {
  it('shows length, time left, or Played', () => {
    assert.strictEqual(episodeLabel(0, 2520), '42 min');
    assert.strictEqual(episodeLabel(0, 3900), '1 hr 5 min');
    assert.strictEqual(episodeLabel(0, 3600), '1 hr');
    assert.strictEqual(episodeLabel(0, 20), '1 min');
    assert.strictEqual(episodeLabel(1440, 2520), '18 min left');
    assert.strictEqual(episodeLabel(2500, 2520), 'Played');
    assert.strictEqual(episodeLabel(0, null), '');
  });
  it('spells out hours and minutes for VoiceOver', () => {
    assert.strictEqual(episodeLabel(0, 2520, true), '42 minutes');
    assert.strictEqual(episodeLabel(0, 3900, true), '1 hour 5 minutes');
    assert.strictEqual(episodeLabel(0, 7200, true), '2 hours');
    assert.strictEqual(episodeLabel(0, 20, true), '1 minute');
    assert.strictEqual(episodeLabel(1440, 2520, true), '18 minutes left');
    assert.strictEqual(episodeLabel(2500, 2520, true), 'Played');
  });
});
