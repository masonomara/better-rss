import assert from 'node:assert/strict';
import { it } from 'node:test';
import { sha256Hex } from '@better-rss/server/hash.ts';

const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

it('matches the SHA-256 vector for "abc" from strings and bytes', async () => {
  assert.strictEqual(await sha256Hex('abc'), ABC);
  assert.strictEqual(await sha256Hex(new TextEncoder().encode('abc')), ABC);
});
