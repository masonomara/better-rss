import { expect, it } from 'vitest';
import { sha256Hex } from '@better-rss/core/hash.ts';

const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

it('matches the SHA-256 vector for "abc" from strings and bytes', async () => {
  expect(await sha256Hex('abc')).toBe(ABC);
  expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(ABC);
});
