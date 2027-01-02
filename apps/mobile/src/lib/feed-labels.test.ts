import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { displaySection, healthLine, needsAttention } from './feed-labels.ts';

// Local-time dates, because healthLine names the day in the device's time zone.
const now = new Date(2026, 2, 12, 9, 0); // Thursday 12 March 2026

describe('healthLine', () => {
  it('says nothing for a healthy feed', () => {
    assert.strictEqual(healthLine('ok', null, now), null);
  });

  it('says a gone feed has stopped', () => {
    assert.deepStrictEqual(healthLine('gone', new Date(2026, 2, 11), now), {
      text: 'This feed has stopped',
      gone: true,
    });
  });

  it('names the weekday of a success within the last week', () => {
    assert.deepStrictEqual(healthLine('failing', new Date(2026, 2, 9, 8, 0), now), {
      text: 'Not updating since Monday',
      gone: false,
    });
  });

  it('names the date of an older success', () => {
    assert.deepStrictEqual(healthLine('failing', new Date(2026, 1, 20), now), {
      text: 'Not updating since 20 Feb',
      gone: false,
    });
  });

  it('says only "Not updating" when the feed never succeeded', () => {
    assert.deepStrictEqual(healthLine('failing', null, now), { text: 'Not updating', gone: false });
  });
});

describe('needsAttention', () => {
  it('is true for failing and gone feeds', () => {
    assert.strictEqual(needsAttention('failing'), true);
    assert.strictEqual(needsAttention('gone'), true);
    assert.strictEqual(needsAttention('ok'), false);
  });
});

describe('displaySection', () => {
  it('shows sections of up to four words', () => {
    assert.strictEqual(displaySection('Tech'), 'Tech');
    assert.strictEqual(displaySection('Science and Nature Today'), 'Science and Nature Today');
  });

  it('ignores surrounding spaces when counting words', () => {
    assert.notStrictEqual(displaySection('  Science and Nature Today  '), null);
  });

  it('hides missing or long sections', () => {
    assert.strictEqual(displaySection(null), null);
    assert.strictEqual(displaySection(''), null);
    assert.strictEqual(displaySection('The Best Of Everything Online'), null);
  });
});
