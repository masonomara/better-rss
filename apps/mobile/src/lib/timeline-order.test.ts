import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isAhead, markerIndex, newestOf, type Position } from './timeline-order.ts';

const at = (minute: number, id: number): Position => ({
  sort_at: `2026-03-01T10:${String(minute).padStart(2, '0')}:00Z`,
  id,
});

// The timeline is newest first.
const items = [at(40, 4), at(30, 3), at(30, 2), at(10, 1)];

describe('markerIndex', () => {
  it('puts the marker above the newest item already seen', () => {
    assert.strictEqual(markerIndex(items, at(30, 3)), 1);
    assert.strictEqual(markerIndex(items, at(20, 9)), 3);
  });

  it('breaks equal times by id', () => {
    assert.strictEqual(markerIndex(items, at(30, 2)), 2);
  });

  it('shows no marker when nothing is new, everything is new, or nothing was seen', () => {
    assert.strictEqual(markerIndex(items, at(40, 4)), null);
    assert.strictEqual(markerIndex(items, at(50, 5)), null);
    assert.strictEqual(markerIndex(items, at(0, 0)), null);
    assert.strictEqual(markerIndex(items, null), null);
    assert.strictEqual(markerIndex([], at(30, 3)), null);
  });
});

describe('newestOf', () => {
  it('picks the latest time, then the highest id', () => {
    assert.deepStrictEqual(newestOf([at(10, 1), at(30, 2), at(30, 3), at(20, 9)]), at(30, 3));
  });

  it('is null for no items', () => {
    assert.strictEqual(newestOf([]), null);
  });
});

describe('isAhead', () => {
  it('is true only for a strictly later position', () => {
    assert.strictEqual(isAhead(at(30, 3), at(30, 2)), true);
    assert.strictEqual(isAhead(at(30, 2), at(30, 2)), false);
    assert.strictEqual(isAhead(at(10, 9), at(30, 2)), false);
  });

  it('is true when nothing is known yet', () => {
    assert.strictEqual(isAhead(at(10, 1), null), true);
    assert.strictEqual(isAhead(at(10, 1), undefined), true);
  });
});
