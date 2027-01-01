import { Pressable, StyleSheet, View } from 'react-native';
import { pressedOpacity, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
import { Icon } from './Icon.tsx';

/** A circular-arrow skip button: negative seconds skip back. */
export function SkipButton({ seconds, size, onPress }: { seconds: number; size: number; onPress: () => void }) {
  const theme = useTheme();
  const back = seconds < 0;
  const amount = Math.abs(seconds);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${back ? 'Back' : 'Forward'} ${amount} seconds`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { width: Math.max(tapTarget, size + 16), height: Math.max(tapTarget, size + 16) },
        pressed ? { opacity: pressedOpacity } : null,
      ]}
    >
      <Icon name={back ? 'back' : 'forward'} filled={false} color={theme.textHigh} size={size} />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={styles.center}>
          <AppText
            role="caption2"
            emphasized
            tabular
            chrome
            allowFontScaling={false}
            style={{ fontSize: Math.round(size * 0.36) }}
          >
            {amount}
          </AppText>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
