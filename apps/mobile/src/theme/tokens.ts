import type { PressableStateCallbackType, StyleProp, ViewStyle } from 'react-native';
import type { ThemeName } from '../lib/prefs-model.ts';

export type Theme = {
  background: string;
  surfaceOne: string;
  textHigh: string;
  textMedium: string;
  textLow: string;
  border: string;
};

const palette = (
  background: string,
  surfaceOne: string,
  textHigh: string,
  textMedium: string,
  textLow: string,
  border: string,
): Theme => ({
  background,
  surfaceOne,
  textHigh,
  textMedium,
  textLow,
  border,
});

// Apple Books' six themes, each with a light and a dark look. Apple publishes no values; these are close
// approximations (Focus's cream is a measured #FFFCF4).
export const themes: Record<ThemeName, { light: Theme; dark: Theme }> = {
  original: {
    light: palette('#FFFFFF', '#F2F2F7', '#000000', '#3C3C43', '#8E8E93', '#E5E5EA'),
    dark: palette('#000000', '#1C1C1E', '#FFFFFF', '#D1D1D6', '#8E8E93', '#2C2C2E'),
  },
  quiet: {
    light: palette('#E8E8E8', '#DCDCDC', '#2B2B2B', '#555555', '#8A8A8A', '#CFCFCF'),
    dark: palette('#3A3A3C', '#48484A', '#D1D1D6', '#AEAEB2', '#8E8E93', '#545458'),
  },
  paper: {
    light: palette('#F6F3EC', '#ECE7DC', '#1C1B19', '#4D4A44', '#8C877D', '#DED8CB'),
    dark: palette('#1E1E1E', '#2A2A2A', '#E8E4DA', '#B8B3A8', '#7D796F', '#343434'),
  },
  bold: {
    light: palette('#FFFFFF', '#F2F2F7', '#000000', '#1C1C1E', '#6C6C70', '#D1D1D6'),
    dark: palette('#000000', '#1C1C1E', '#FFFFFF', '#E5E5EA', '#98989D', '#38383A'),
  },
  calm: {
    light: palette('#F3E9D7', '#E9DCC5', '#3B2F23', '#5E4E3D', '#998770', '#DCCDB2'),
    dark: palette('#2A241C', '#362E24', '#E6D7BF', '#BBA98F', '#857660', '#423829'),
  },
  focus: {
    light: palette('#FFFCF4', '#F4EFE2', '#1A1A1A', '#474540', '#8F8B80', '#E8E2D2'),
    dark: palette('#1B1A17', '#262420', '#ECE8DE', '#B9B4A8', '#7F7A6F', '#34312B'),
  },
};

export const accent = '#D9480F';
export const onAccent = '#FFFFFF';
export const danger = '#B91C1C';
export const warning = '#D97706';
export const placeholderInk = '#3F3F46';
export const badgeBackground = 'rgba(0,0,0,0.75)';

export const radii = { card: 18, sheet: 20 } as const;

export const tapTarget = 44;

const pressedOpacity = 0.5;

/** A Pressable style callback: the given styles, faded to pressedOpacity while held. */
export const dimWhenPressed =
  (...styles: StyleProp<ViewStyle>[]) =>
  ({ pressed }: PressableStateCallbackType): StyleProp<ViewStyle> => [
    ...styles,
    pressed ? { opacity: pressedOpacity } : null,
  ];

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;

export const collectionColors = {
  grey: { light: '#E4E4E7', dark: '#2A2A2E', icon: '#52525B' },
  orange: { light: '#FDE3D4', dark: '#4A2412', icon: '#D9480F' },
  green: { light: '#D8F0DD', dark: '#173A20', icon: '#2F8F46' },
  blue: { light: '#D6E6FA', dark: '#16304F', icon: '#2B6CB0' },
  purple: { light: '#E6DCF7', dark: '#2E2147', icon: '#7C4DBA' },
  pink: { light: '#F8DAE6', dark: '#4A1C32', icon: '#C2477A' },
} as const;

const placeholderColors = ['#E8D9C5', '#D5E3D3', '#D3DEE8', '#E5D3E0', '#E8D3D3', '#DDD9E8'] as const;

export const placeholderColor = (title: string): string => {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) % 997;
  return placeholderColors[hash % placeholderColors.length] ?? placeholderColors[0];
};
