import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mapPool } from '@better-rss/server/refresh.ts';

describe('mapPool', () => {
  it('never exceeds the concurrency limit and preserves order', async () => {
    let active = 0;
    let peak = 0;
    const results = await mapPool([30, 5, 20, 1, 10, 15], 2, async (ms) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, ms));
      active--;
      return ms * 2;
    });
    assert.deepStrictEqual(results, [60, 10, 40, 2, 20, 30]);
    assert.strictEqual(peak, 2);
  });

  it('handles empty input', async () => {
    assert.deepStrictEqual(await mapPool([], 4, async (n: number) => n), []);
  });
});
