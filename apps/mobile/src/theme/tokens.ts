export const themes = {
  white: { background: '#FFFFFF', surfaceOne: '#F4F4F5', textHigh: '#18181B', textMedium: '#52525B', textLow: '#A1A1AA', border: '#E4E4E7' },
  paper: { background: '#F8F3E8', surfaceOne: '#EFE8D8', textHigh: '#2B2620', textMedium: '#5C5346', textLow: '#9A8F7E', border: '#E2D9C6' },
  grey: { background: '#E9E9EB', surfaceOne: '#DEDEE1', textHigh: '#1C1C1F', textMedium: '#4E4E55', textLow: '#8D8D95', border: '#CFCFD4' },
  night: { background: '#111113', surfaceOne: '#1C1C1F', textHigh: '#F4F4F5', textMedium: '#B4B4BB', textLow: '#71717A', border: '#2A2A2E' },
} as const;

export type ThemeName = keyof typeof themes;
export const isDarkTheme = (name: ThemeName): boolean => name === 'night';
export type Theme = (typeof themes)[ThemeName];

export const accent = '#D9480F';
export const onAccent = '#FFFFFF';
export const danger = '#B91C1C';
export const warning = '#D97706';
export const placeholderInk = '#3F3F46';
export const badgeBackground = 'rgba(0,0,0,0.75)';

export const radii = { card: 18, sheet: 20 } as const;

export const tapTarget = 44;

export const pressedOpacity = 0.5;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;

export const type = { letterSpacingSerif: -0.2, baseSize: 17, step: 1 } as const;

export const collectionColors = {
  grey: { light: '#E4E4E7', dark: '#2A2A2E', icon: '#52525B' },
  orange: { light: '#FDE3D4', dark: '#4A2412', icon: '#D9480F' },
  green: { light: '#D8F0DD', dark: '#173A20', icon: '#2F8F46' },
  blue: { light: '#D6E6FA', dark: '#16304F', icon: '#2B6CB0' },
  purple: { light: '#E6DCF7', dark: '#2E2147', icon: '#7C4DBA' },
  pink: { light: '#F8DAE6', dark: '#4A1C32', icon: '#C2477A' },
} as const;


export const fonts = { title: undefined, body: undefined } as const;

const placeholderColors = ['#E8D9C5', '#D5E3D3', '#D3DEE8', '#E5D3E0', '#E8D3D3', '#DDD9E8'] as const;

export const placeholderColor = (title: string): string => {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) % 997;
  return placeholderColors[hash % placeholderColors.length] ?? placeholderColors[0];
};
