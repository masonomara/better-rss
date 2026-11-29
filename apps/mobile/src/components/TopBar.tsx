import { useNavigation } from '@react-navigation/native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Avatar } from './Avatar.tsx';

export function TopBar({ title, right }: { title: string; right?: ReactNode }) {
  const theme = useTheme();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Profile"
        onPress={() => navigation.navigate('Profile')}
        style={({ pressed }) => [styles.side, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Avatar size={32} />
      </Pressable>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.textHigh }]}>
        {title}
      </Text>
      <View style={styles.side}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s },
  side: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600' },
});
