import { describe, expect, it } from 'vitest';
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
} from '../src/prefs.ts';

describe('themes', () => {
  it('are the six Apple Books themes', () => expect(THEMES).toEqual(['original', 'quiet', 'paper', 'bold', 'calm', 'focus']));

  it('Bold turns on bold text by default', () => {
    expect(THEME_DEFAULTS.bold.bold).toBe(true);
    expect(THEMES.filter((theme) => THEME_DEFAULTS[theme].bold)).toEqual(['bold']);
  });

  it('choosing a theme brings its font and bold text', () => {
    expect(themePatch('focus')).toEqual({ theme: 'focus', font: THEME_DEFAULTS.focus.font, bold: false });
    expect(themePatch('bold')).toEqual({ theme: 'bold', font: THEME_DEFAULTS.bold.font, bold: true });
  });

  it('reset restores the theme font and the default layout, and turns Customize off', () => {
    expect(resetTheme('calm')).toEqual({ font: THEME_DEFAULTS.calm.font, bold: false, customize: false, ...LAYOUT_DEFAULTS });
  });
});

describe('isDark', () => {
  it.each(APPEARANCES)('%s', (appearance) => {
    const prefs = { appearance };
    expect([isDark(prefs, false), isDark(prefs, true)]).toEqual(
      appearance === 'dark' ? [true, true] : appearance === 'light' ? [false, false] : [false, true],
    );
  });
});

describe('readingStyle', () => {
  const custom = { ...DEFAULT_PREFS, line_spacing: 4, letter_spacing: 2, word_spacing: 3, margins: 0, justify: true };

  it('uses the default layout while Customize is off', () => {
    const style = readingStyle({ ...custom, customize: false });
    expect(style).toMatchObject({ lineHeight: 1.6, letterSpacingEm: 0, wordSpacingEm: 0, marginPx: 20, justify: false });
  });

  it('uses the sliders once Customize is on', () => {
    const style = readingStyle({ ...custom, customize: true });
    expect(style).toMatchObject({ lineHeight: 2, letterSpacingEm: 0.04, wordSpacingEm: 0.3, marginPx: 8, justify: true });
  });

  it('carries size, font and bold text', () => {
    const style = readingStyle({ ...DEFAULT_PREFS, text_size: 20, font: 'palatino', bold: true });
    expect(style).toMatchObject({ size: 20, bold: true });
    expect(style.font.native).toBe('Palatino');
  });
});

describe('helpers', () => {
  it('oneOf falls back', () => {
    expect(oneOf(THEMES, 'paper', 'original')).toBe('paper');
    expect(oneOf(THEMES, 'white', 'original')).toBe('original');
    expect(oneOf(THEMES, undefined, 'quiet')).toBe('quiet');
  });

  it('clampSize rounds and bounds', () => {
    expect(clampSize(13)).toBe(14);
    expect(clampSize(30)).toBe(24);
    expect(clampSize(17.6)).toBe(18);
    expect(clampSize(Number.NaN)).toBe(17);
  });

  it('clampStep keeps a slider step in 0–4', () => {
    expect(clampStep(-1, 2)).toBe(0);
    expect(clampStep(9, 2)).toBe(4);
    expect(clampStep(Number.NaN, 2)).toBe(2);
  });

  it('sizeDelta is points from 17', () => expect(sizeDelta({ text_size: 20 })).toBe(3));

  it('asPrefs repairs unknown values from a row', () => {
    expect(asPrefs({ ...DEFAULT_PREFS, theme: 'sepia', font: 'comic', text_size: 99, margins: 12 })).toEqual({
      ...DEFAULT_PREFS,
      text_size: 24,
      margins: 4,
    });
  });
});

describe('cardText', () => {
  it('uses the chosen font, line and letter spacing at the card size', () => {
    expect(cardText({ ...DEFAULT_PREFS, font: 'georgia', customize: true, line_spacing: 4, letter_spacing: 1 })).toEqual({
      fontFamily: 'Georgia',
      fontSize: 14,
      lineHeight: 28,
      letterSpacing: 0.28,
    });
  });

  it('follows the text size', () => expect(cardText({ ...DEFAULT_PREFS, text_size: DEFAULT_PREFS.text_size + 2 }).fontSize).toBe(16));

  it('is bold when Bold Text is on', () => expect(cardText({ ...DEFAULT_PREFS, bold: true }).fontWeight).toBe('700'));
});
