import { activeTheme } from '@better-rss/core/prefs.ts';
import { useColorScheme } from 'react-native';
import { usePrefs } from '../lib/prefs.ts';
import { themes, type Theme, type ThemeName } from './tokens.ts';

export function useThemeName(): ThemeName {
  return activeTheme(usePrefs(), useColorScheme() === 'dark');
}

export function useTheme(): Theme {
  return themes[useThemeName()];
}
