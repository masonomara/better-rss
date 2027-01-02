import { ActivityIndicator, Pressable, StyleSheet, TextInput, type TextInputProps, View } from 'react-native';
import { accent, dimWhenPressed, onAccent, radii, space, tapTarget } from '../theme/tokens.ts';
import { typography } from '../theme/typography.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';

export function Field(props: TextInputProps) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <TextInput
        placeholderTextColor={theme.textLow}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        {...props}
        style={[styles.input, { backgroundColor: theme.surfaceOne, color: theme.textHigh }, props.style]}
      />
    </View>
  );
}

export function PrimaryButton({ label, busy, onPress }: { label: string; busy?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={dimWhenPressed(styles.primary)}>
      {busy ? (
        <ActivityIndicator color={onAccent} />
      ) : (
        <AppText role="headline" tone="onAccent">
          {label}
        </AppText>
      )}
    </Pressable>
  );
}

export function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={dimWhenPressed(styles.link)}>
      <AppText role="subheadline" tone="medium">
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: space.m },
  input: { ...typography.body, minHeight: tapTarget, borderRadius: radii.card, paddingHorizontal: space.l },
  primary: {
    minHeight: tapTarget,
    borderRadius: radii.card,
    backgroundColor: accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.s,
  },
  link: { minHeight: tapTarget, alignItems: 'center', justifyContent: 'center' },
});
