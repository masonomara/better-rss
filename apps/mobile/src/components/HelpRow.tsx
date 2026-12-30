import { Pressable, StyleSheet } from 'react-native';
import { WEB_URL } from '../lib/config.ts';
import { openInApp } from '../lib/safari.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { AppText } from './AppText.tsx';

export function HelpRow() {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => openInApp(`${WEB_URL}/rss`)}
      style={({ pressed }) => [styles.row, pressed ? { opacity: pressedOpacity } : null]}
    >
      <AppText role="subheadline" tone="medium">
        What is RSS? ›
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: tapTarget, justifyContent: 'center', paddingHorizontal: space.l, marginVertical: space.m },
});
