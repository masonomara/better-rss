import { useRef } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import NativeDevice from '../../specs/NativeDevice.ts';
import { reduceMotion } from '../lib/motion.ts';
import { accent, pressedOpacity, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Icon, type IconName } from './Icon.tsx';

const POP_MS = 75;

export function SaveIcon({ name, on, label, onPress }: { name: IconName; on: boolean; label: string; onPress: () => void }) {
  const theme = useTheme();
  const scale = useRef(new Animated.Value(1)).current;

  const press = () => {
    if (!on) {
      NativeDevice.impact();
      if (!reduceMotion()) {
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.2, duration: POP_MS, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: POP_MS, useNativeDriver: true }),
        ]).start();
      }
    }
    onPress();
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      hitSlop={8}
      onPress={press}
      style={({ pressed }) => [styles.button, pressed ? { opacity: pressedOpacity } : null]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Icon name={name} filled={on} color={on ? accent : theme.textLow} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
});
