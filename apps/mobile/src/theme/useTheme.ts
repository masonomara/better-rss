import { DefaultTheme, type Theme as NavigationTheme } from '@react-navigation/native';
import { useColorScheme } from 'react-native';
import { usePrefs } from '../lib/prefs.ts';
import { isDark } from '../lib/prefs-model.ts';
import { accent, type Theme, themes } from './tokens.ts';

export function useIsDark(): boolean {
  return isDark(usePrefs(), useColorScheme() === 'dark');
}

export function useTheme(): Theme {
  const prefs = usePrefs();
  const dark = isDark(prefs, useColorScheme() === 'dark');
  return themes[prefs.theme][dark ? 'dark' : 'light'];
}

export function useNavigationTheme(): NavigationTheme {
  const dark = useIsDark();
  const palette = useTheme();
  return {
    dark,
    colors: {
      ...DefaultTheme.colors,
      primary: accent,
      background: palette.background,
      card: palette.background,
      text: palette.textHigh,
      border: palette.border,
      notification: accent,
    },
    fonts: {
      regular: { fontFamily: 'System', fontWeight: '400' },
      medium: { fontFamily: 'System', fontWeight: '500' },
      bold: { fontFamily: 'System', fontWeight: '600' },
      heavy: { fontFamily: 'System', fontWeight: '700' },
    },
  };
}
