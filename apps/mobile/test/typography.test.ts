import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BASE_SIZE,
  cardSummaryStyle,
  cardTitleStyle,
  DEFAULT_PREFS,
  FONTS,
  MAX_SIZE,
  MIN_SIZE,
} from '../src/lib/prefs-model.ts';
import { type ReaderDoc, type ReaderStyle, readerHtml } from '../src/lib/reader-html.ts';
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

describe('Reader HTML Apple HIG typography scale', () => {
  const baseStyle: ReaderStyle = {
    background: '#FFFFFF',
    text: '#000000',
    secondary: '#3C3C43',
    link: '#D9480F',
    titleFont: FONTS.sf.css,
    bodyFont: FONTS.sf.css,
    size: BASE_SIZE,
    lineHeight: 1.6,
    letterSpacingEm: 0,
    wordSpacingEm: 0,
    marginPx: 20,
    bold: false,
    justify: false,
  };

  const doc: ReaderDoc = {
    title: 'Sample',
    publication: 'Pub',
    author: 'Author',
    date: 'Dec 29, 2026',
    url: 'https://example.com/post',
    html: '<h2>Section</h2><p>Body</p>',
    image: null,
  };

  it('keeps heading order and stays >= 11pt across the full size range', () => {
    for (let size = MIN_SIZE; size <= MAX_SIZE; size++) {
      const s = readerTypeScale(size);
      assert.ok(s.caption.fontSize >= MIN_LEGIBLE_SIZE);
      assert.ok(s.meta.fontSize >= MIN_LEGIBLE_SIZE);
      assert.ok(s.h1.fontSize > s.h2.fontSize && s.h2.fontSize > s.h3.fontSize && s.h3.fontSize > s.h4.fontSize);
    }
  });

  it('emits letter and word spacing only when set', () => {
    const html = readerHtml(doc, baseStyle);
    assert.ok(!html.includes('letter-spacing:'));
    assert.ok(!html.includes('word-spacing:'));

    const custom = readerHtml(doc, { ...baseStyle, letterSpacingEm: 0.04, wordSpacingEm: 0.1 });
    assert.ok(custom.includes('letter-spacing: 0.04em;'));
    assert.ok(custom.includes('word-spacing: 0.1em;'));
  });
});
