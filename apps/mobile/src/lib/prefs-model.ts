// Modelled on Apple Books' Themes & Settings. Apple publishes no slider values, so the steps are close approximations.
import { clampLegibleSize, TYPOGRAPHY_SPEC, type HigFontWeight } from '../theme/typography-spec.ts';

export const THEMES = ['original', 'quiet', 'paper', 'bold', 'calm', 'focus'] as const;
export const APPEARANCES = ['light', 'dark', 'system'] as const;
export const FONT_NAMES = ['athelas', 'charter', 'georgia', 'iowan', 'palatino', 'sf', 'seravek', 'times'] as const;
export const MIN_SIZE = 14;
export const MAX_SIZE = 24;
export const BASE_SIZE = TYPOGRAPHY_SPEC.body.fontSize;

export type ThemeName = (typeof THEMES)[number];
export type Appearance = (typeof APPEARANCES)[number];
export type FontName = (typeof FONT_NAMES)[number];

export type Font = { label: string; css: string; native: string | undefined; serif: boolean };

export const FONTS: Record<FontName, Font> = {
  athelas: { label: 'Athelas', css: 'Athelas, Georgia, serif', native: 'Athelas', serif: true },
  charter: { label: 'Charter', css: 'Charter, Georgia, serif', native: 'Charter', serif: true },
  georgia: { label: 'Georgia', css: 'Georgia, serif', native: 'Georgia', serif: true },
  iowan: { label: 'Iowan', css: '"Iowan Old Style", Georgia, serif', native: 'Iowan Old Style', serif: true },
  palatino: { label: 'Palatino', css: 'Palatino, "Palatino Linotype", Georgia, serif', native: 'Palatino', serif: true },
  sf: { label: 'San Francisco', css: '-apple-system, system-ui, sans-serif', native: undefined, serif: false },
  seravek: { label: 'Seravek', css: 'Seravek, -apple-system, sans-serif', native: 'Seravek', serif: false },
  times: { label: 'Times New Roman', css: '"Times New Roman", Times, serif', native: 'Times New Roman', serif: true },
};

export const THEME_DEFAULTS: Record<ThemeName, { font: FontName; bold: boolean }> = {
  original: { font: 'charter', bold: false },
  quiet: { font: 'athelas', bold: false },
  paper: { font: 'iowan', bold: false },
  bold: { font: 'sf', bold: true },
  calm: { font: 'palatino', bold: false },
  focus: { font: 'seravek', bold: false },
};

// Each slider has five stops, 0–4.
export const LINE_HEIGHTS = [1.3, 1.45, 1.6, 1.8, 2] as const;
export const LETTER_SPACINGS_EM = [0, 0.02, 0.04, 0.06, 0.08] as const;
export const WORD_SPACINGS_EM = [0, 0.1, 0.2, 0.3, 0.4] as const;
export const MARGINS_PX = [8, 14, 20, 32, 48] as const;
export const MAX_STEP = 4;

export const LAYOUT_DEFAULTS = { line_spacing: 2, letter_spacing: 0, word_spacing: 0, margins: 2, justify: false } as const;

export type Prefs = {
  text_size: number;
  theme: ThemeName;
  appearance: Appearance;
  font: FontName;
  bold: boolean;
  customize: boolean;
  line_spacing: number;
  letter_spacing: number;
  word_spacing: number;
  margins: number;
  justify: boolean;
  tag_chips: boolean;
  show_shorts: boolean;
};

export const DEFAULT_PREFS: Prefs = {
  text_size: BASE_SIZE,
  theme: 'original',
  appearance: 'system',
  ...THEME_DEFAULTS.original,
  customize: false,
  ...LAYOUT_DEFAULTS,
  tag_chips: true,
  show_shorts: false,
};

export function oneOf<T extends string>(values: readonly T[], value: string | null | undefined, fallback: T): T {
  return values.find((candidate) => candidate === value) ?? fallback;
}

export const clampSize = (size: number): number =>
  Number.isFinite(size) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size))) : BASE_SIZE;

export const clampStep = (step: number, fallback: number): number =>
  Number.isFinite(step) ? Math.min(MAX_STEP, Math.max(0, Math.round(step))) : fallback;

export const isDark = (prefs: Pick<Prefs, 'appearance'>, systemDark: boolean): boolean =>
  prefs.appearance === 'dark' || (prefs.appearance === 'system' && systemDark);

export const themePatch = (theme: ThemeName): Pick<Prefs, 'theme' | 'font' | 'bold'> => ({ theme, ...THEME_DEFAULTS[theme] });

export const resetTheme = (theme: ThemeName) => ({ ...THEME_DEFAULTS[theme], customize: false, ...LAYOUT_DEFAULTS });

export const sizeDelta = (prefs: Pick<Prefs, 'text_size'>): number => prefs.text_size - BASE_SIZE;

export type ReadingStyle = {
  font: Font;
  bold: boolean;
  size: number;
  lineHeight: number;
  letterSpacingEm: number;
  wordSpacingEm: number;
  marginPx: number;
  justify: boolean;
};

// Books ignores the layout sliders until "Accessibility & Layout Options" (customize) is on.
export function readingStyle(prefs: Omit<Prefs, 'theme' | 'appearance' | 'tag_chips' | 'show_shorts'>): ReadingStyle {
  const layout = prefs.customize ? prefs : LAYOUT_DEFAULTS;
  return {
    font: FONTS[prefs.font],
    bold: prefs.bold,
    size: prefs.text_size,
    lineHeight: LINE_HEIGHTS[clampStep(layout.line_spacing, LAYOUT_DEFAULTS.line_spacing)] ?? LINE_HEIGHTS[2],
    letterSpacingEm: LETTER_SPACINGS_EM[clampStep(layout.letter_spacing, 0)] ?? 0,
    wordSpacingEm: WORD_SPACINGS_EM[clampStep(layout.word_spacing, 0)] ?? 0,
    marginPx: MARGINS_PX[clampStep(layout.margins, LAYOUT_DEFAULTS.margins)] ?? MARGINS_PX[2],
    justify: layout.justify,
  };
}

export type PrefsRow = {
  text_size: number;
  theme: string;
  appearance: string;
  font: string;
  bold: boolean;
  customize: boolean;
  line_spacing: number;
  letter_spacing: number;
  word_spacing: number;
  margins: number;
  justify: boolean;
  tag_chips: boolean;
  show_shorts: boolean;
};

export function asPrefs(row: PrefsRow): Prefs {
  return {
    text_size: clampSize(row.text_size),
    theme: oneOf(THEMES, row.theme, DEFAULT_PREFS.theme),
    appearance: oneOf(APPEARANCES, row.appearance, DEFAULT_PREFS.appearance),
    font: oneOf(FONT_NAMES, row.font, DEFAULT_PREFS.font),
    bold: row.bold,
    customize: row.customize,
    line_spacing: clampStep(row.line_spacing, LAYOUT_DEFAULTS.line_spacing),
    letter_spacing: clampStep(row.letter_spacing, LAYOUT_DEFAULTS.letter_spacing),
    word_spacing: clampStep(row.word_spacing, LAYOUT_DEFAULTS.word_spacing),
    margins: clampStep(row.margins, LAYOUT_DEFAULTS.margins),
    justify: row.justify,
    tag_chips: row.tag_chips,
    show_shorts: row.show_shorts,
  };
}

export const CARD_TITLE_SIZE = TYPOGRAPHY_SPEC.headline.fontSize;
export const CARD_SUMMARY_SIZE = TYPOGRAPHY_SPEC.subheadline.fontSize;

type ReadingPrefs = Omit<Prefs, 'theme' | 'appearance' | 'tag_chips' | 'show_shorts'>;

export type CardTextStyle = {
  fontFamily?: string;
  fontSize: number;
  lineHeight: number;
  fontWeight: HigFontWeight;
  letterSpacing?: number;
};

function buildCardStyle(
  prefs: ReadingPrefs,
  baseSize: number,
  baseLineHeight: number,
  regularWeight: HigFontWeight,
  boldWeight: HigFontWeight,
): CardTextStyle {
  const fontSize = clampLegibleSize(baseSize + sizeDelta(prefs));
  const style = readingStyle({ ...prefs, text_size: fontSize });
  const defaultLeadingRatio = baseLineHeight / baseSize;
  const lineHeightRatio = prefs.customize
    ? defaultLeadingRatio * (style.lineHeight / LINE_HEIGHTS[LAYOUT_DEFAULTS.line_spacing])
    : defaultLeadingRatio;
  const result: CardTextStyle = {
    fontSize,
    lineHeight: Math.max(fontSize + 2, Math.round(fontSize * lineHeightRatio)),
    fontWeight: style.bold ? boldWeight : regularWeight,
  };
  if (style.font.native) result.fontFamily = style.font.native;
  // Omit letterSpacing when 0 so iOS SF Pro keeps native optical kerning and dynamic tracking.
  if (style.letterSpacingEm > 0) result.letterSpacing = fontSize * style.letterSpacingEm;
  return result;
}

/** Apple HIG Headline (17/22, Semibold; Bold when Bold Text is on) scaled by user Appearance prefs. */
export function cardTitleStyle(prefs: ReadingPrefs): CardTextStyle {
  return buildCardStyle(
    prefs,
    CARD_TITLE_SIZE,
    TYPOGRAPHY_SPEC.headline.lineHeight,
    TYPOGRAPHY_SPEC.headline.fontWeight,
    '700',
  );
}

/** Apple HIG Subheadline (15/20, Regular; Semibold when Bold Text is on) scaled by user Appearance prefs. */
export function cardSummaryStyle(prefs: ReadingPrefs): CardTextStyle {
  return buildCardStyle(
    prefs,
    CARD_SUMMARY_SIZE,
    TYPOGRAPHY_SPEC.subheadline.lineHeight,
    TYPOGRAPHY_SPEC.subheadline.fontWeight,
    TYPOGRAPHY_SPEC.subheadline.emphasizedWeight,
  );
}
