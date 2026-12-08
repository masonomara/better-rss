import { describe, expect, it } from 'vitest';
import { activeTheme, APPEARANCES, asPrefs, cardType, clampSize, DEFAULT_PREFS, oneOf, sizeDelta, THEMES } from '../src/prefs.ts';

describe('activeTheme', () => {
  const cases = THEMES.flatMap((theme) => APPEARANCES.map((appearance) => ({ theme, appearance })));

  it.each(cases)('$theme / $appearance', ({ theme, appearance }) => {
    const light = activeTheme({ theme, appearance }, false);
    const dark = activeTheme({ theme, appearance }, true);
    if (appearance === 'dark') {
      expect([light, dark]).toEqual(['night', 'night']);
    } else if (appearance === 'light') {
      expect(light).toBe(theme === 'night' ? 'white' : theme);
      expect(dark).toBe(light);
    } else {
      expect(light).toBe(theme === 'night' ? 'white' : theme);
      expect(dark).toBe('night');
    }
  });
});

describe('helpers', () => {
  it('oneOf falls back', () => {
    expect(oneOf(THEMES, 'paper', 'white')).toBe('paper');
    expect(oneOf(THEMES, 'sepia', 'white')).toBe('white');
    expect(oneOf(THEMES, undefined, 'grey')).toBe('grey');
  });

  it('clampSize rounds and bounds', () => {
    expect(clampSize(13)).toBe(14);
    expect(clampSize(30)).toBe(24);
    expect(clampSize(17.6)).toBe(18);
    expect(clampSize(Number.NaN)).toBe(17);
  });

  it('sizeDelta is points from 17', () => expect(sizeDelta({ text_size: 20 })).toBe(3));

  it('asPrefs repairs unknown values from a row', () => {
    expect(asPrefs({ ...DEFAULT_PREFS, theme: 'sepia', font: 'comic', text_size: 99 })).toEqual({ ...DEFAULT_PREFS, text_size: 24 });
  });
});

describe('cardType', () => {
  it('uses Charter, base 14, normal, normal for defaults', () => {
    const result = cardType(DEFAULT_PREFS, 14);
    expect(result).toEqual({
      fontFamily: 'Charter',
      fontSize: 14,
      lineHeight: expect.closeTo(14 * 1.55, 4),
      letterSpacing: 0,
    });
  });

  it('renders Avenir Next with loose/wide adjustments', () => {
    const result = cardType({ ...DEFAULT_PREFS, font: 'avenir', text_size: 20, line_spacing: 'loose', letter_spacing: 'wide' }, 14);
    expect(result.fontFamily).toBe('Avenir Next');
    expect(result.fontSize).toBe(17); // 14 + 20 - 17
    expect(result.lineHeight).toBeCloseTo(17 * 1.75, 4);
    expect(result.letterSpacing).toBeCloseTo(17 * 0.02, 4);
  });

  it('sf gives System', () => {
    expect(cardType({ ...DEFAULT_PREFS, font: 'sf' }, 14).fontFamily).toBe('System');
  });
});
