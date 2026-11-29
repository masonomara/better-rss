import { describe, expect, it } from 'vitest';
import { healthLine, needsAttention } from '../src/health-line.ts';

const now = new Date(2026, 10, 28, 12);

describe('healthLine', () => {
  it('names the weekday within a week', () => {
    expect(healthLine('failing', new Date(2026, 10, 24, 9), now)).toEqual({ text: 'Not updating since Tuesday', gone: false });
  });
  it('names the date after a week', () => {
    expect(healthLine('failing', new Date(2026, 10, 3, 9), now)).toEqual({ text: 'Not updating since 3 Nov', gone: false });
  });
  it('handles a feed that never succeeded', () => expect(healthLine('failing', null, now)).toEqual({ text: 'Not updating', gone: false }));
  it('says gone', () => expect(healthLine('gone', null, now)).toEqual({ text: 'This feed has stopped', gone: true }));
  it('says nothing for ok and slow', () => {
    expect(healthLine('ok', null, now)).toBeNull();
    expect(healthLine('slow', null, now)).toBeNull();
  });
  it('flags failing and gone', () => {
    const states = ['ok', 'slow', 'failing', 'gone'] as const;
    expect(states.map(needsAttention)).toEqual([false, false, true, true]);
});
});
