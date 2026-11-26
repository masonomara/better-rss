import { Pressable, StyleSheet, Text } from 'react-native';
import { accent, pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function CheckRow({ label, checked, onPress }: { label: string; checked?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={checked === undefined ? undefined : { checked }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
    >
      <Text style={[styles.label, { color: theme.textHigh }]}>{label}</Text>
      {checked ? <Text style={[styles.check, { color: accent }]}>✓</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: tapTarget + space.s, paddingHorizontal: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { fontSize: 17 },
  check: { fontSize: 18, fontWeight: '700' },
});
