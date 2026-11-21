import { describe, expect, it } from 'vitest';
import { pickItemImage } from '@better-rss/core/images.ts';

describe('pickItemImage', () => {
  const order = ['mediaImage', 'mediaThumbnail', 'enclosureImage', 'firstContentImage'] as const;

  it('follows the precedence for every subset of candidates', () => {
    for (let mask = 0; mask < 16; mask++) {
      const candidates: Partial<Record<(typeof order)[number], string>> = {};
      order.forEach((key, bit) => {
        if (mask & (1 << bit)) candidates[key] = key;
      });
      const expected = order.find((key) => candidates[key]) ?? null;
      expect(pickItemImage(candidates)).toBe(expected);
    }
  });
});
