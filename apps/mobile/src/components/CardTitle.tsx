import { type StyleProp, StyleSheet, Text, type TextStyle } from 'react-native';
import { usePrefs } from '../lib/prefs.ts';
import { cardTitleStyle } from '../lib/prefs-model.ts';
import { dynamicTypeRamp } from '../theme/typography.ts';
import { useTheme } from '../theme/useTheme.ts';

/** A timeline card's headline, sized by the reader's Appearance prefs. Renders nothing for an untitled card. */
export function CardTitle({ title, lines, style }: { title: string; lines: number; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  const titleStyle = cardTitleStyle(usePrefs());
  if (!title) return null;
  return (
    <Text
      dynamicTypeRamp={dynamicTypeRamp('headline')}
      style={[styles.title, style, titleStyle, { color: theme.textHigh }]}
      numberOfLines={lines}
    >
      {title}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: 12 },
});
