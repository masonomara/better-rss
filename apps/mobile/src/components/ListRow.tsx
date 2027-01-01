import type { ReactNode } from 'react';
import { type AccessibilityState, Pressable, StyleSheet, Switch, View } from 'react-native';
import { accent, dimWhenPressed, space, tapTarget } from '../theme/tokens.ts';
import type { TextRole } from '../theme/typography-spec.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText, type TextTone } from './AppText.tsx';

/** Standard iOS list-row disclosure chevron, hidden from VoiceOver to avoid redundant announcements. */
export function Disclosure() {
  return (
    <AppText role="headline" tone="low" chrome accessibilityElementsHidden importantForAccessibility="no">
      ›
    </AppText>
  );
}

type ListRowProps = { label: string; onPress: () => void; role?: TextRole; tone?: TextTone };

/** A full-width tappable row: a label, an optional accessory at the far end, and a hairline below. */
export function ListRow({
  label,
  onPress,
  role = 'body',
  tone = 'high',
  accessibilityState,
  accessory,
}: ListRowProps & { accessibilityState?: AccessibilityState; accessory?: ReactNode }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      onPress={onPress}
      style={dimWhenPressed(styles.row, { borderColor: theme.border })}
    >
      <AppText role={role} tone={tone}>
        {label}
      </AppText>
      {accessory}
    </Pressable>
  );
}

export function DisclosureRow(props: ListRowProps) {
  return <ListRow {...props} accessory={<Disclosure />} />;
}

/** A row with a checkmark when `checked`. Leave `checked` out for an action row such as "New tag…". */
export function CheckRow({ label, checked, onPress }: { label: string; checked?: boolean; onPress: () => void }) {
  return (
    <ListRow
      label={label}
      onPress={onPress}
      accessibilityState={checked === undefined ? undefined : { checked }}
      accessory={
        checked ? (
          <AppText role="headline" tone="accent" accessibilityElementsHidden importantForAccessibility="no">
            ✓
          </AppText>
        ) : null
      }
    />
  );
}

export function SwitchRow({
  label,
  accessibilityLabel,
  value,
  onChange,
}: {
  label: string;
  accessibilityLabel: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderColor: theme.border }]}>
      <AppText role="body" tone="high">
        {label}
      </AppText>
      <Switch
        accessibilityLabel={accessibilityLabel}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: accent }}
      />
    </View>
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
