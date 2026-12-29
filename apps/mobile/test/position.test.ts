import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { comparePosition, isAhead, markerIndex, newestOf } from '../src/lib/position.ts';

const at = (hour: number, id: number) => ({ sort_at: `2026-11-20T${String(hour).padStart(2, '0')}:00:00Z`, id });
const items = [at(12, 5), at(11, 4), at(10, 3), at(10, 2), at(9, 1)];

describe('markerIndex', () => {
  it('is null with no position', () => assert.strictEqual(markerIndex(items, null), null));
  it('is null when nothing is new', () => assert.strictEqual(markerIndex(items, at(12, 5)), null));
  it('sits above the newest item already seen', () => assert.strictEqual(markerIndex(items, at(10, 3)), 2));
  it('breaks sort_at ties by id', () => assert.strictEqual(markerIndex(items, at(10, 2)), 3));
  it('is null when everything loaded is new', () => assert.strictEqual(markerIndex(items, at(1, 1)), null));
});

describe('newestOf and isAhead', () => {
  it('finds the newest', () => assert.deepStrictEqual(newestOf([at(9, 1), at(12, 5), at(10, 3)]), at(12, 5)));
  it('handles an empty list', () => assert.strictEqual(newestOf([]), null));
  it('moves only forward', () => {
    assert.strictEqual(isAhead(at(10, 3), at(10, 2)), true);
    assert.strictEqual(isAhead(at(10, 2), at(10, 3)), false);
    assert.strictEqual(isAhead(at(10, 2), null), true);
    assert.strictEqual(comparePosition(at(10, 2), at(10, 2)), 0);
  });
});
