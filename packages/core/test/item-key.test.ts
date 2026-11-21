import { describe, expect, it } from 'vitest';
import { assignItemKeys } from '@better-rss/core/item-key.ts';
import type { RawItem } from '@better-rss/core/types.ts';

const base = 'https://example.com';
const item = (fields: Partial<RawItem>): RawItem => ({ enclosures: [], ...fields });

describe('assignItemKeys', () => {
  it('uses a unique GUID', async () => {
    expect(await assignItemKeys([item({ guid: 'a' }), item({ guid: 'b' })], base)).toEqual(['g:a', 'g:b']);
  });
  it('falls back to the link when every GUID is the same', async () => {
    const keys = await assignItemKeys(
      [item({ guid: '1', link: '/a' }), item({ guid: '1', link: '/b' })],
      base,
    );
    expect(keys).toEqual(['l:https://example.com/a', 'l:https://example.com/b']);
  });
  it('falls back to a hash when GUID and link both repeat', async () => {
    const keys = await assignItemKeys(
      [item({ guid: '1', link: '/a', title: 'x' }), item({ guid: '1', link: '/a', title: 'y' })],
      base,
    );
    expect(keys.every((key) => key.startsWith('h:'))).toBe(true);
    expect(new Set(keys).size).toBe(2);
  });
  it('normalizes relative and tracked links before counting', async () => {
    const keys = await assignItemKeys(
      [item({ link: '/a?utm_source=x' }), item({ link: 'https://example.com/a' })],
      base,
    );
    expect(keys[0]).toMatch(/^h:/);
    expect(keys[1]).toMatch(/^h:/);
  });
  it('is stable across runs', async () => {
    const items = [item({ title: 'x', published: 'p', summaryHtml: 's' })];
    expect(await assignItemKeys(items, base)).toEqual(await assignItemKeys(items, base));
  });
  it('hashes items with neither GUID nor link', async () => {
    const [key] = await assignItemKeys([item({ title: 'only title' })], base);
    expect(key).toMatch(/^h:[0-9a-f]{64}$/);
  });
});
