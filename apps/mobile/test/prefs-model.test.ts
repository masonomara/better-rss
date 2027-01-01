import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cardSummaryStyle, cardTitleStyle, DEFAULT_PREFS, FONTS, MIN_SIZE } from '../src/lib/prefs-model.ts';
import { MIN_LEGIBLE_SIZE } from '../src/theme/typography-spec.ts';

describe('timeline card reading typography', () => {
  it('preserves title-over-summary hierarchy when Bold Text is on and stays >= 11pt at MIN_SIZE', () => {
    const boldPrefs = { ...DEFAULT_PREFS, text_size: MIN_SIZE, font: 'sf' as const, bold: true };
    const title = cardTitleStyle(boldPrefs);
    const summary = cardSummaryStyle(boldPrefs);

    assert.strictEqual(FONTS.sf.native, undefined);
    assert.strictEqual(title.fontFamily, undefined);
    assert.ok(title.fontSize > summary.fontSize);
    assert.ok(summary.fontSize >= MIN_LEGIBLE_SIZE);
    assert.strictEqual(title.fontWeight, '700');
    assert.strictEqual(summary.fontWeight, '600');
  });

  it('applies user line and letter spacing overrides only when customize is enabled', () => {
    const uncustomized = cardSummaryStyle({ ...DEFAULT_PREFS, customize: false, line_spacing: 4, letter_spacing: 4 });
    assert.strictEqual(uncustomized.lineHeight, 20);
    assert.strictEqual(uncustomized.letterSpacing, undefined);

    const customized = cardSummaryStyle({ ...DEFAULT_PREFS, customize: true, line_spacing: 4, letter_spacing: 2 });
    assert.ok(customized.lineHeight > 20);
    assert.ok(customized.letterSpacing !== undefined && customized.letterSpacing > 0);
  });
});
