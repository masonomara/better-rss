import { isDark } from '@better-rss/core/prefs.ts';
import { useColorScheme } from 'react-native';
import { usePrefs } from '../lib/prefs.ts';
import { themes, type Theme } from './tokens.ts';

export function useIsDark(): boolean {
  return isDark(usePrefs(), useColorScheme() === 'dark');
}

export function useTheme(): Theme {
  const prefs = usePrefs();
  const dark = isDark(prefs, useColorScheme() === 'dark');
  return themes[prefs.theme][dark ? 'dark' : 'light'];
}
