export const THEMES = ['white', 'paper', 'grey', 'night'] as const;
export const APPEARANCES = ['light', 'dark', 'system'] as const;
export const LINE_SPACINGS = ['tight', 'normal', 'loose'] as const;
export const LETTER_SPACINGS = ['tight', 'normal', 'wide'] as const;
export const FONT_NAMES = ['charter', 'iowan', 'georgia', 'sf', 'avenir', 'helvetica'] as const;
export const MIN_SIZE = 14;
export const MAX_SIZE = 24;
export const BASE_SIZE = 17;

export type ThemeName = (typeof THEMES)[number];
export type Appearance = (typeof APPEARANCES)[number];
export type LineSpacing = (typeof LINE_SPACINGS)[number];
export type LetterSpacing = (typeof LETTER_SPACINGS)[number];
export type FontName = (typeof FONT_NAMES)[number];

export type Font = { label: string; css: string; native: string; serif: boolean };

export const FONTS: Record<FontName, Font> = {
  charter: { label: 'Charter', css: 'Charter, Georgia, serif', native: 'Charter', serif: true },
  iowan: { label: 'Iowan', css: '"Iowan Old Style", Georgia, serif', native: 'Iowan Old Style', serif: true },
  georgia: { label: 'Georgia', css: 'Georgia, serif', native: 'Georgia', serif: true },
  sf: { label: 'San Francisco', css: '-apple-system, system-ui, sans-serif', native: 'System', serif: false },
  avenir: { label: 'Avenir Next', css: '"Avenir Next", -apple-system, sans-serif', native: 'Avenir Next', serif: false },
  helvetica: { label: 'Helvetica', css: '"Helvetica Neue", -apple-system, sans-serif', native: 'Helvetica Neue', serif: false },
};

export type Prefs = {
  text_size: number;
  theme: ThemeName;
  appearance: Appearance;
  font: FontName;
  line_spacing: LineSpacing;
  letter_spacing: LetterSpacing;
  tag_chips: boolean;
};

export const DEFAULT_PREFS: Prefs = {
  text_size: BASE_SIZE,
  theme: 'white',
  appearance: 'system',
  font: 'charter',
  line_spacing: 'normal',
  letter_spacing: 'normal',
  tag_chips: true,
};

export const LINE_HEIGHT: Record<LineSpacing, number> = { tight: 1.4, normal: 1.55, loose: 1.75 };
export const LETTER_SPACING_EM: Record<LetterSpacing, number> = { tight: -0.01, normal: 0, wide: 0.02 };

export function oneOf<T extends string>(values: readonly T[], value: string | null | undefined, fallback: T): T {
  return values.find((candidate) => candidate === value) ?? fallback;
}

export const clampSize = (size: number): number =>
  Number.isFinite(size) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size))) : BASE_SIZE;

export function activeTheme(prefs: Pick<Prefs, 'theme' | 'appearance'>, systemDark: boolean): ThemeName {
  const dark = prefs.appearance === 'dark' || (prefs.appearance === 'system' && systemDark);
  if (dark) return 'night';
  return prefs.theme === 'night' ? 'white' : prefs.theme;
}

export const sizeDelta = (prefs: Pick<Prefs, 'text_size'>): number => prefs.text_size - BASE_SIZE;

export type CardType = { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing: number };

export function cardType(prefs: Pick<Prefs, 'font' | 'text_size' | 'line_spacing' | 'letter_spacing'>, base: number): CardType {
  const fontSize = base + sizeDelta(prefs);
  return {
    fontFamily: FONTS[prefs.font].native,
    fontSize,
    lineHeight: fontSize * LINE_HEIGHT[prefs.line_spacing],
    letterSpacing: fontSize * LETTER_SPACING_EM[prefs.letter_spacing],
  };
}

export type PrefsRow = {
  text_size: number;
  theme: string;
  appearance: string;
  font: string;
  line_spacing: string;
  letter_spacing: string;
  tag_chips: boolean;
};

export function asPrefs(row: PrefsRow): Prefs {
  return {
    text_size: clampSize(row.text_size),
    theme: oneOf(THEMES, row.theme, DEFAULT_PREFS.theme),
    appearance: oneOf(APPEARANCES, row.appearance, DEFAULT_PREFS.appearance),
    font: oneOf(FONT_NAMES, row.font, DEFAULT_PREFS.font),
    line_spacing: oneOf(LINE_SPACINGS, row.line_spacing, DEFAULT_PREFS.line_spacing),
    letter_spacing: oneOf(LETTER_SPACINGS, row.letter_spacing, DEFAULT_PREFS.letter_spacing),
    tag_chips: row.tag_chips,
  };
}
