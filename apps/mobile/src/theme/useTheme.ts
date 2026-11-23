import { useColorScheme } from 'react-native';
import { themeFor, type Theme } from './tokens.ts';

export function useTheme(): Theme {
  return themeFor(useColorScheme() === 'dark');
}
