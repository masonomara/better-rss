import { useNavigation } from '@react-navigation/native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { AppText } from './AppText.tsx';
import { Avatar } from './Avatar.tsx';

export function TopBar({ title, right }: { title: string; right?: ReactNode }) {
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
      <AppText role="headline" tone="high" chrome numberOfLines={1} accessibilityRole="header" style={styles.title}>
        {title}
      </AppText>
      <View style={styles.side}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s },
  side: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center' },
});
