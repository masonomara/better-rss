import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_SIZE, MIN_SIZE } from '../src/lib/prefs-model.ts';
import {
  clampLegibleSize,
  MIN_LEGIBLE_SIZE,
  readerTypeScale,
  TEXT_ROLES,
  TYPOGRAPHY_SPEC,
} from '../src/theme/typography-spec.ts';

const ALLOWED_WEIGHTS = new Set(['400', '500', '600', '700']);

describe('Apple HIG iOS typography specification', () => {
  it('enforces >= 11pt legibility, non-colliding leading, and forbids ultralight/thin/light weights', () => {
    for (const role of TEXT_ROLES) {
      const spec = TYPOGRAPHY_SPEC[role];
      assert.ok(spec.fontSize >= MIN_LEGIBLE_SIZE, `${role} fontSize below ${MIN_LEGIBLE_SIZE}`);
      assert.ok(spec.tightLineHeight >= spec.fontSize + 2, `${role} tightLineHeight too tight`);
      assert.ok(spec.lineHeight >= spec.tightLineHeight, `${role} lineHeight < tightLineHeight`);
      assert.ok(spec.looseLineHeight > spec.lineHeight, `${role} looseLineHeight <= lineHeight`);
      assert.ok(ALLOWED_WEIGHTS.has(spec.fontWeight), `${role} uses disallowed weight ${spec.fontWeight}`);
      assert.ok(
        ALLOWED_WEIGHTS.has(spec.emphasizedWeight),
        `${role} uses disallowed emphasizedWeight ${spec.emphasizedWeight}`,
      );
    }
    assert.strictEqual(clampLegibleSize(8), MIN_LEGIBLE_SIZE);
    assert.strictEqual(clampLegibleSize(16.4), 16);
  });
});

describe('Reader HTML Apple HIG typography scale', () => {
  it('keeps heading order and stays >= 11pt across the full size range', () => {
    for (let size = MIN_SIZE; size <= MAX_SIZE; size++) {
      const s = readerTypeScale(size);
      assert.ok(s.caption.fontSize >= MIN_LEGIBLE_SIZE);
      assert.ok(s.meta.fontSize >= MIN_LEGIBLE_SIZE);
      assert.ok(s.h1.fontSize > s.h2.fontSize && s.h2.fontSize > s.h3.fontSize && s.h3.fontSize > s.h4.fontSize);
    }
  });
});
