import { describe, expect, it } from 'vitest';
import { mapPool } from '@better-rss/server/pool.ts';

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
    expect(results).toEqual([60, 10, 40, 2, 20, 30]);
    expect(peak).toBe(2);
  });

  it('handles empty input', async () => {
    expect(await mapPool([], 4, async (n: number) => n)).toEqual([]);
  });
});
