import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { healthLine, needsAttention } from '../src/lib/health-line.ts';

const now = new Date(2026, 10, 28, 12);

describe('healthLine', () => {
  it('names the weekday within a week', () => {
    assert.deepStrictEqual(healthLine('failing', new Date(2026, 10, 24, 9), now), { text: 'Not updating since Tuesday', gone: false });
  });
  it('names the date after a week', () => {
    assert.deepStrictEqual(healthLine('failing', new Date(2026, 10, 3, 9), now), { text: 'Not updating since 3 Nov', gone: false });
  });
  it('handles a feed that never succeeded', () => assert.deepStrictEqual(healthLine('failing', null, now), { text: 'Not updating', gone: false }));
  it('says gone', () => assert.deepStrictEqual(healthLine('gone', null, now), { text: 'This feed has stopped', gone: true }));
  it('says nothing for ok and slow', () => {
    assert.strictEqual(healthLine('ok', null, now), null);
    assert.strictEqual(healthLine('slow', null, now), null);
  });
  it('flags failing and gone', () => {
    const states = ['ok', 'slow', 'failing', 'gone'] as const;
    assert.deepStrictEqual(states.map(needsAttention), [false, false, true, true]);
});
});
