import { appleAuth, AppleButton } from '@invertase/react-native-apple-authentication';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { appleCredential, googleCredential } from '../auth/credentials.ts';
import { authMessage, isCancelled, continueWithProvider, type Outcome } from '../auth/account.ts';
import { pending } from '../auth/pending.ts';
import { accent, danger, onAccent, pressedOpacity, radii, space, tapTarget } from '../theme/tokens.ts';
import { typography } from '../theme/typography.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';

export function Field({ error, ...props }: TextInputProps & { error?: string | null }) {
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
      {error ? (
        <AppText role="footnote" tone="danger" style={styles.error}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

export function PrimaryButton({ label, busy, onPress }: { label: string; busy?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.primary, pressed ? { opacity: pressedOpacity } : null]}
    >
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
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.link, pressed ? { opacity: pressedOpacity } : null]}>
      <AppText role="subheadline" tone="medium">
        {label}
      </AppText>
    </Pressable>
  );
}

export function AuthHeader({ title, line }: { title: string; line: string }) {
  return (
    <View style={styles.heading}>
      <AppText role="title1" emphasized tone="high" accessibilityRole="header">
        {title}
      </AppText>
      <AppText role="callout" tone="medium" style={styles.headingLine}>
        {line}
      </AppText>
    </View>
  );
}

export function Divider() {
  const theme = useTheme();
  return (
    <View style={styles.divider}>
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
      <AppText role="footnote" tone="low">
        or
      </AppText>
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
    </View>
  );
}

export function Banner({ message }: { message: string | null }) {
  return message ? (
    <View accessibilityRole="alert" style={styles.banner}>
      <AppText role="subheadline" emphasized tone="onAccent" style={styles.bannerLabel}>
        {message}
      </AppText>
    </View>
  ) : null;
}

const BANNER_MS = 5000;

export function useBanner() {
  const [message, setMessage] = useState<string | null>(null);
  return {
    message,
    show(next: string) {
      setMessage(next);
      setTimeout(() => setMessage(null), BANNER_MS);
    },
    clear: () => setMessage(null),
  };
}

export function ProviderButtons({ onDone, onError }: { onDone: (outcome: Outcome) => void; onError?: (message: string) => void }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);

  const run = async (get: typeof appleCredential) => {
    setBusy(true);
    try {
      const credential = await get();
      pending.setName(credential.fullName);
      onDone(await continueWithProvider(credential));
    } catch (error) {
      if (error instanceof Error && !isCancelled(error)) (onError ?? ((message) => Alert.alert('Could not continue', message)))(authMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.providers, busy ? styles.dim : null]} pointerEvents={busy ? 'none' : 'auto'}>
      {appleAuth.isSupported ? (
        <AppleButton
          buttonStyle={AppleButton.Style.BLACK}
          buttonType={AppleButton.Type.CONTINUE}
          style={styles.apple}
          onPress={() => run(appleCredential)}
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => run(googleCredential)}
        style={({ pressed }) => [styles.google, { backgroundColor: theme.surfaceOne }, pressed ? { opacity: pressedOpacity } : null]}
      >
        <AppText role="headline" tone="high">
          Continue with Google
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: space.m },
  input: { ...typography.body, minHeight: tapTarget, borderRadius: radii.card, paddingHorizontal: space.l },
  error: { marginTop: space.xs, marginLeft: space.s },
  primary: { minHeight: tapTarget, borderRadius: radii.card, backgroundColor: accent, alignItems: 'center', justifyContent: 'center', marginTop: space.s },
  link: { minHeight: tapTarget, alignItems: 'center', justifyContent: 'center' },
  banner: { position: 'absolute', top: space.s, left: space.l, right: space.l, padding: space.m, borderRadius: radii.card, backgroundColor: danger, zIndex: 1 },
  bannerLabel: { textAlign: 'center' },
  heading: { marginBottom: space.xl },
  headingLine: { marginTop: space.s },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space.m, marginVertical: space.l },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  providers: { marginBottom: space.xs },
  dim: { opacity: 0.5 },
  apple: { height: tapTarget, width: '100%', marginBottom: space.m },
  google: { minHeight: tapTarget, borderRadius: radii.card, alignItems: 'center', justifyContent: 'center' },
});
