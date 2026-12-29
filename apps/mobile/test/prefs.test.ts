import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  APPEARANCES,
  asPrefs,
  cardText,
  clampSize,
  clampStep,
  DEFAULT_PREFS,
  isDark,
  LAYOUT_DEFAULTS,
  oneOf,
  readingStyle,
  resetTheme,
  sizeDelta,
  THEME_DEFAULTS,
  themePatch,
  THEMES,
} from '../src/lib/prefs-model.ts';

describe('themes', () => {
  it('are the six Apple Books themes', () => assert.deepStrictEqual(THEMES, ['original', 'quiet', 'paper', 'bold', 'calm', 'focus']));

  it('Bold turns on bold text by default', () => {
    assert.strictEqual(THEME_DEFAULTS.bold.bold, true);
    assert.deepStrictEqual(THEMES.filter((theme) => THEME_DEFAULTS[theme].bold), ['bold']);
  });

  it('choosing a theme brings its font and bold text', () => {
    assert.deepStrictEqual(themePatch('focus'), { theme: 'focus', font: THEME_DEFAULTS.focus.font, bold: false });
    assert.deepStrictEqual(themePatch('bold'), { theme: 'bold', font: THEME_DEFAULTS.bold.font, bold: true });
  });

  it('reset restores the theme font and the default layout, and turns Customize off', () => {
    assert.deepStrictEqual(resetTheme('calm'), { font: THEME_DEFAULTS.calm.font, bold: false, customize: false, ...LAYOUT_DEFAULTS });
  });
});

describe('isDark', () => {
  for (const appearance of APPEARANCES) {
    it(`${appearance}`, () => {
    const prefs = { appearance };
    assert.deepStrictEqual([isDark(prefs, false), isDark(prefs, true)], appearance === 'dark' ? [true, true] : appearance === 'light' ? [false, false] : [false, true]);
  });
  }
});

describe('readingStyle', () => {
  const custom = { ...DEFAULT_PREFS, line_spacing: 4, letter_spacing: 2, word_spacing: 3, margins: 0, justify: true };

  it('uses the default layout while Customize is off', () => {
    const style = readingStyle({ ...custom, customize: false });
    assert.partialDeepStrictEqual(style, { lineHeight: 1.6, letterSpacingEm: 0, wordSpacingEm: 0, marginPx: 20, justify: false });
  });

  it('uses the sliders once Customize is on', () => {
    const style = readingStyle({ ...custom, customize: true });
    assert.partialDeepStrictEqual(style, { lineHeight: 2, letterSpacingEm: 0.04, wordSpacingEm: 0.3, marginPx: 8, justify: true });
  });

  it('carries size, font and bold text', () => {
    const style = readingStyle({ ...DEFAULT_PREFS, text_size: 20, font: 'palatino', bold: true });
    assert.partialDeepStrictEqual(style, { size: 20, bold: true });
    assert.strictEqual(style.font.native, 'Palatino');
  });
});

describe('helpers', () => {
  it('oneOf falls back', () => {
    assert.strictEqual(oneOf(THEMES, 'paper', 'original'), 'paper');
    assert.strictEqual(oneOf(THEMES, 'white', 'original'), 'original');
    assert.strictEqual(oneOf(THEMES, undefined, 'quiet'), 'quiet');
  });

  it('clampSize rounds and bounds', () => {
    assert.strictEqual(clampSize(13), 14);
    assert.strictEqual(clampSize(30), 24);
    assert.strictEqual(clampSize(17.6), 18);
    assert.strictEqual(clampSize(Number.NaN), 17);
  });

  it('clampStep keeps a slider step in 0–4', () => {
    assert.strictEqual(clampStep(-1, 2), 0);
    assert.strictEqual(clampStep(9, 2), 4);
    assert.strictEqual(clampStep(Number.NaN, 2), 2);
  });

  it('sizeDelta is points from 17', () => assert.strictEqual(sizeDelta({ text_size: 20 }), 3));

  it('asPrefs repairs unknown values from a row', () => {
    assert.deepStrictEqual(asPrefs({ ...DEFAULT_PREFS, theme: 'sepia', font: 'comic', text_size: 99, margins: 12 }), {
      ...DEFAULT_PREFS,
      text_size: 24,
      margins: 4,
    });
  });
});

describe('cardText', () => {
  it('uses the chosen font, line and letter spacing at the card size', () => {
    assert.deepStrictEqual(cardText({ ...DEFAULT_PREFS, font: 'georgia', customize: true, line_spacing: 4, letter_spacing: 1 }), {
      fontFamily: 'Georgia',
      fontSize: 14,
      lineHeight: 28,
      letterSpacing: 0.28,
    });
  });

  it('follows the text size', () => assert.strictEqual(cardText({ ...DEFAULT_PREFS, text_size: DEFAULT_PREFS.text_size + 2 }).fontSize, 16));

  it('is bold when Bold Text is on', () => assert.strictEqual(cardText({ ...DEFAULT_PREFS, bold: true }).fontWeight, '700'));
});
