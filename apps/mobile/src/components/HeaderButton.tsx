import { Pressable, StyleSheet } from 'react-native';
import { space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { shareLink } from './card-actions.ts';
import { Icon, type IconName } from './Icon.tsx';

/** An icon button for a stack header's right side. Greyed out while disabled. */
export function HeaderButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: IconName;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      disabled={disabled}
      onPress={onPress}
      style={styles.button}
    >
      <Icon name={icon} filled={false} color={disabled ? theme.textLow : theme.textHigh} />
    </Pressable>
  );
}

export function ShareButton({ url }: { url: string | null | undefined }) {
  return (
    <HeaderButton
      icon="share"
      label="Share"
      disabled={!url}
      onPress={() => {
        if (url) shareLink(url);
      }}
    />
  );
}

const styles = StyleSheet.create({
  button: {
    width: tapTarget,
    height: tapTarget,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -space.s,
  },
});
