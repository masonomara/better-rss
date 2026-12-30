import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BASE_SIZE,
  DEFAULT_PREFS,
  FONTS,
  MAX_SIZE,
  MIN_SIZE,
  cardSummaryStyle,
  cardTitleStyle,
} from '../src/lib/prefs-model.ts';
import { readerHtml, type ReaderDoc, type ReaderStyle } from '../src/lib/reader-html.ts';
import {
  MIN_LEGIBLE_SIZE,
  TEXT_ROLES,
  TYPOGRAPHY_SPEC,
  clampLegibleSize,
  readerTypeScale,
  resolveRoleMetrics,
} from '../src/theme/typography-spec.ts';

const ALLOWED_WEIGHTS = new Set(['400', '500', '600', '700']);

describe('Apple HIG iOS typography specification', () => {
  it('defines all 11 iOS Dynamic Type roles at Large (default) metrics', () => {
    const expected = [
      ['largeTitle', 34, 41, '400', '700', 0.4],
      ['title1', 28, 34, '400', '700', 0.38],
      ['title2', 22, 28, '400', '700', -0.26],
      ['title3', 20, 25, '400', '600', -0.45],
      ['headline', 17, 22, '600', '600', -0.43],
      ['body', 17, 22, '400', '600', -0.43],
      ['callout', 16, 21, '400', '600', -0.31],
      ['subheadline', 15, 20, '400', '600', -0.23],
      ['footnote', 13, 18, '400', '600', -0.08],
      ['caption1', 12, 16, '400', '600', 0],
      ['caption2', 11, 13, '400', '600', 0.06],
    ] as const;

    assert.strictEqual(TEXT_ROLES.length, expected.length);
    for (const [role, size, leading, weight, emphasized, tracking] of expected) {
      const spec = TYPOGRAPHY_SPEC[role];
      assert.strictEqual(spec.ramp, role);
      assert.strictEqual(spec.fontSize, size);
      assert.strictEqual(spec.lineHeight, leading);
      assert.strictEqual(spec.fontWeight, weight);
      assert.strictEqual(spec.emphasizedWeight, emphasized);
      assert.strictEqual(spec.tracking, tracking);
    }
  });

  it('enforces >= 11pt legibility, non-colliding leading, and forbids ultralight/thin/light weights', () => {
    for (const role of TEXT_ROLES) {
      const spec = TYPOGRAPHY_SPEC[role];
      assert.ok(spec.fontSize >= MIN_LEGIBLE_SIZE, `${role} fontSize below ${MIN_LEGIBLE_SIZE}`);
      assert.ok(spec.tightLineHeight >= spec.fontSize + 2, `${role} tightLineHeight too tight`);
      assert.ok(spec.lineHeight >= spec.tightLineHeight, `${role} lineHeight < tightLineHeight`);
      assert.ok(spec.looseLineHeight > spec.lineHeight, `${role} looseLineHeight <= lineHeight`);
      assert.ok(ALLOWED_WEIGHTS.has(spec.fontWeight), `${role} uses disallowed weight ${spec.fontWeight}`);
      assert.ok(ALLOWED_WEIGHTS.has(spec.emphasizedWeight), `${role} uses disallowed emphasizedWeight ${spec.emphasizedWeight}`);
    }
    assert.strictEqual(clampLegibleSize(8), MIN_LEGIBLE_SIZE);
    assert.strictEqual(clampLegibleSize(16.4), 16);
  });

  it('resolves role metrics with emphasized weight, leading variants, and optional non-iOS tracking', () => {
    assert.deepStrictEqual(resolveRoleMetrics('body'), { fontSize: 17, lineHeight: 22, fontWeight: '400' });
    assert.deepStrictEqual(resolveRoleMetrics('body', { emphasized: true, leading: 'loose', includeTracking: true }), {
      fontSize: 17,
      lineHeight: 24,
      fontWeight: '600',
      letterSpacing: -0.43,
    });
    assert.deepStrictEqual(resolveRoleMetrics('caption1', { leading: 'tight', includeTracking: true }), {
      fontSize: 12,
      lineHeight: 14,
      fontWeight: '400',
    });
  });
});

describe('timeline card reading typography', () => {
  it('uses HIG Headline (17/22) for titles and Subheadline (15/20) for summaries at default prefs', () => {
    const title = cardTitleStyle(DEFAULT_PREFS);
    const summary = cardSummaryStyle(DEFAULT_PREFS);

    assert.strictEqual(title.fontSize, 17);
    assert.strictEqual(title.lineHeight, 22);
    assert.strictEqual(title.fontWeight, '600');
    assert.strictEqual(title.letterSpacing, undefined);

    assert.strictEqual(summary.fontSize, 15);
    assert.strictEqual(summary.lineHeight, 20);
    assert.strictEqual(summary.fontWeight, '400');
    assert.strictEqual(summary.letterSpacing, undefined);
  });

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

  it('matches exact Apple HIG heading & metadata sizes at 17pt and stays >= 11pt across the full size range', () => {
    const atDefault = readerTypeScale(BASE_SIZE);
    assert.deepStrictEqual(atDefault.h1, { fontSize: 28, lineHeight: 34, fontWeight: '700' });
    assert.deepStrictEqual(atDefault.h2, { fontSize: 22, lineHeight: 28, fontWeight: '700' });
    assert.deepStrictEqual(atDefault.h3, { fontSize: 20, lineHeight: 25, fontWeight: '600' });
    assert.deepStrictEqual(atDefault.h4, { fontSize: 17, lineHeight: 22, fontWeight: '600' });
    assert.deepStrictEqual(atDefault.meta, { fontSize: 13, lineHeight: 18, fontWeight: '400' });
    assert.deepStrictEqual(atDefault.caption, { fontSize: 12, lineHeight: 16, fontWeight: '400' });

    for (let size = MIN_SIZE; size <= MAX_SIZE; size++) {
      const s = readerTypeScale(size);
      assert.ok(s.caption.fontSize >= MIN_LEGIBLE_SIZE);
      assert.ok(s.meta.fontSize >= MIN_LEGIBLE_SIZE);
      assert.ok(s.h1.fontSize > s.h2.fontSize && s.h2.fontSize > s.h3.fontSize && s.h3.fontSize > s.h4.fontSize);
    }
  });

  it('emits HIG heading rules, monospace code, tabular tables, and omits zero letter/word spacing', () => {
    const html = readerHtml(doc, baseStyle);
    assert.ok(html.includes('h1 { font: 700 28px/34px'));
    assert.ok(html.includes('article h1, article h2 { font: 700 22px/28px'));
    assert.ok(html.includes('article h3 { font: 600 20px/25px'));
    assert.ok(html.includes('article h4, article h5, article h6 { font: 600 17px/22px'));
    assert.ok(html.includes('.source { display: block; color: #3C3C43; font: 400 13px/18px'));
    assert.ok(html.includes('ui-monospace, SFMono-Regular'));
    assert.ok(html.includes('font-variant-numeric: tabular-nums'));
    assert.ok(!html.includes('letter-spacing:'));
    assert.ok(!html.includes('word-spacing:'));

    const custom = readerHtml(doc, { ...baseStyle, letterSpacingEm: 0.04, wordSpacingEm: 0.1 });
    assert.ok(custom.includes('letter-spacing: 0.04em;'));
    assert.ok(custom.includes('word-spacing: 0.1em;'));
  });
});
