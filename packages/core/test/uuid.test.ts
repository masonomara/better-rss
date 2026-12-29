import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { uuidV4 } from '@better-rss/core/uuid.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuidV4', () => {
  it('sets the version and variant bits and formats the rest from the bytes', () => {
    assert.strictEqual(uuidV4(new Uint8Array(16)), '00000000-0000-4000-8000-000000000000');
    assert.strictEqual(uuidV4(new Uint8Array(16).fill(255)), 'ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('keeps every other bit', () => {
    const bytes = Uint8Array.from({ length: 16 }, (_, i) => i * 16 + i);
    assert.strictEqual(uuidV4(bytes), '00112233-4455-4677-8899-aabbccddeeff');
  });

  it('does not change the input', () => {
    const bytes = new Uint8Array(16).fill(255);
    uuidV4(bytes);
    assert.strictEqual(bytes.every((value) => value === 255), true);
  });

  it('always produces a valid v4 UUID', () => {
    for (let i = 0; i < 50; i++) {
      assert.match(uuidV4(Uint8Array.from({ length: 16 }, (_, j) => (i * 37 + j * 91) % 256)), UUID);
    }
  });

  it('rejects the wrong length', () => {
    assert.throws(() => uuidV4(new Uint8Array(15)), /16 bytes/);
  });
});
