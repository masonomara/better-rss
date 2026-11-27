import { Pressable, StyleSheet, Text } from 'react-native';
import { WEB_URL } from '../lib/config.ts';
import { openInApp } from '../lib/safari.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function HelpRow() {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => openInApp(`${WEB_URL}/rss`)}
      style={({ pressed }) => [styles.row, pressed ? { opacity: pressedOpacity } : null]}
    >
      <Text style={[styles.label, { color: theme.textMedium }]}>What is RSS? ›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: tapTarget, justifyContent: 'center', paddingHorizontal: space.l, marginVertical: space.m },
  label: { fontSize: 15 },
});
