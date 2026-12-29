import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assignItemKeys } from '@better-rss/core/item-key.ts';
import type { RawItem } from '@better-rss/core/types.ts';

const base = 'https://example.com';
const item = (fields: Partial<RawItem>): RawItem => ({ enclosures: [], ...fields });

describe('assignItemKeys', () => {
  it('uses a unique GUID', async () => {
    assert.deepStrictEqual(await assignItemKeys([item({ guid: 'a' }), item({ guid: 'b' })], base), ['g:a', 'g:b']);
  });
  it('falls back to the link when every GUID is the same', async () => {
    const keys = await assignItemKeys(
      [item({ guid: '1', link: '/a' }), item({ guid: '1', link: '/b' })],
      base,
    );
    assert.deepStrictEqual(keys, ['l:https://example.com/a', 'l:https://example.com/b']);
  });
  it('falls back to a hash when GUID and link both repeat', async () => {
    const keys = await assignItemKeys(
      [item({ guid: '1', link: '/a', title: 'x' }), item({ guid: '1', link: '/a', title: 'y' })],
      base,
    );
    assert.strictEqual(keys.every((key) => key.startsWith('h:')), true);
    assert.strictEqual(new Set(keys).size, 2);
  });
  it('normalizes relative and tracked links before counting', async () => {
    const keys = await assignItemKeys(
      [item({ link: '/a?utm_source=x' }), item({ link: 'https://example.com/a' })],
      base,
    );
    assert.match(keys[0] ?? '', /^h:/);
    assert.match(keys[1] ?? '', /^h:/);
  });
  it('is stable across runs', async () => {
    const items = [item({ title: 'x', published: 'p', summaryHtml: 's' })];
    assert.deepStrictEqual(await assignItemKeys(items, base), await assignItemKeys(items, base));
  });
  it('hashes items with neither GUID nor link', async () => {
    const [key] = await assignItemKeys([item({ title: 'only title' })], base);
    assert.match(key ?? '', /^h:[0-9a-f]{64}$/);
  });
});
