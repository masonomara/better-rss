import { describe, expect, it } from 'vitest';
import { activeTheme, APPEARANCES, asPrefs, cardText, clampSize, DEFAULT_PREFS, oneOf, sizeDelta, THEMES } from '../src/prefs.ts';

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

describe('cardText', () => {
  it('uses the chosen font, line and letter spacing at the card size', () => {
    expect(cardText({ ...DEFAULT_PREFS, font: 'georgia', line_spacing: 'loose', letter_spacing: 'wide' })).toEqual({
      fontFamily: 'Georgia',
      fontSize: 14,
      lineHeight: 25,
      letterSpacing: 0.28,
    });
  });
  it('follows the text size', () => expect(cardText({ ...DEFAULT_PREFS, text_size: DEFAULT_PREFS.text_size + 2 }).fontSize).toBe(16));
});
