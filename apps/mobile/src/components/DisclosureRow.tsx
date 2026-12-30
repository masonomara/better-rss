import { Pressable, StyleSheet } from 'react-native';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import type { TextRole } from '../theme/typography.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText, Disclosure, type TextTone } from './AppText.tsx';

export function DisclosureRow({
  label,
  onPress,
  role = 'body',
  tone = 'high',
}: {
  label: string;
  onPress: () => void;
  role?: TextRole;
  tone?: TextTone;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
    >
      <AppText role={role} tone={tone}>
        {label}
      </AppText>
      <Disclosure />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: tapTarget + space.s,
    paddingHorizontal: space.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
