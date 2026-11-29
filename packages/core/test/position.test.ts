import { describe, expect, it } from 'vitest';
import { comparePosition, isAhead, markerIndex, newestOf } from '../src/position.ts';

const at = (hour: number, id: number) => ({ sort_at: `2026-11-20T${String(hour).padStart(2, '0')}:00:00Z`, id });
const items = [at(12, 5), at(11, 4), at(10, 3), at(10, 2), at(9, 1)];

describe('markerIndex', () => {
  it('is null with no position', () => expect(markerIndex(items, null)).toBeNull());
  it('is null when nothing is new', () => expect(markerIndex(items, at(12, 5))).toBeNull());
  it('sits above the newest item already seen', () => expect(markerIndex(items, at(10, 3))).toBe(2));
  it('breaks sort_at ties by id', () => expect(markerIndex(items, at(10, 2))).toBe(3));
  it('is null when everything loaded is new', () => expect(markerIndex(items, at(1, 1))).toBeNull());
});

describe('newestOf and isAhead', () => {
  it('finds the newest', () => expect(newestOf([at(9, 1), at(12, 5), at(10, 3)])).toEqual(at(12, 5)));
  it('handles an empty list', () => expect(newestOf([])).toBeNull());
  it('moves only forward', () => {
    expect(isAhead(at(10, 3), at(10, 2))).toBe(true);
    expect(isAhead(at(10, 2), at(10, 3))).toBe(false);
    expect(isAhead(at(10, 2), null)).toBe(true);
    expect(comparePosition(at(10, 2), at(10, 2))).toBe(0);
  });
});
