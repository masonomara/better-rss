import { describe, expect, it } from 'vitest';
import { uuidV4 } from '@better-rss/core/uuid.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuidV4', () => {
  it('sets the version and variant bits and formats the rest from the bytes', () => {
    expect(uuidV4(new Uint8Array(16))).toBe('00000000-0000-4000-8000-000000000000');
    expect(uuidV4(new Uint8Array(16).fill(255))).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('keeps every other bit', () => {
    const bytes = Uint8Array.from({ length: 16 }, (_, i) => i * 16 + i);
    expect(uuidV4(bytes)).toBe('00112233-4455-4677-8899-aabbccddeeff');
  });

  it('does not change the input', () => {
    const bytes = new Uint8Array(16).fill(255);
    uuidV4(bytes);
    expect(bytes.every((value) => value === 255)).toBe(true);
  });

  it('always produces a valid v4 UUID', () => {
    for (let i = 0; i < 50; i++) {
      expect(uuidV4(Uint8Array.from({ length: 16 }, (_, j) => (i * 37 + j * 91) % 256))).toMatch(UUID);
    }
  });

  it('rejects the wrong length', () => {
    expect(() => uuidV4(new Uint8Array(15))).toThrow('16 bytes');
  });
});
