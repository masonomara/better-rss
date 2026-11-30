import { appleAuth, AppleButton } from '@invertase/react-native-apple-authentication';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { appleCredential, googleCredential } from '../auth/credentials.ts';
import { authMessage, isCancelled, continueWithProvider, type Outcome } from '../auth/account.ts';
import { pending } from '../auth/pending.ts';
import { accent, danger, onAccent, pressedOpacity, radii, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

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
      {error ? <Text style={styles.error}>{error}</Text> : null}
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
      {busy ? <ActivityIndicator color={onAccent} /> : <Text style={styles.primaryLabel}>{label}</Text>}
    </Pressable>
  );
}

export function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.link, pressed ? { opacity: pressedOpacity } : null]}>
      <Text style={[styles.linkLabel, { color: theme.textMedium }]}>{label}</Text>
    </Pressable>
  );
}

export function AuthHeader({ title, line }: { title: string; line: string }) {
  const theme = useTheme();
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={[styles.headingTitle, { color: theme.textHigh }]}>
        {title}
      </Text>
      <Text style={[styles.headingLine, { color: theme.textMedium }]}>{line}</Text>
    </View>
  );
}

export function Divider() {
  const theme = useTheme();
  return (
    <View style={styles.divider}>
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
      <Text style={[styles.dividerLabel, { color: theme.textLow }]}>or</Text>
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
    </View>
  );
}

export function Banner({ message }: { message: string | null }) {
  return message ? (
    <View accessibilityRole="alert" style={styles.banner}>
      <Text style={styles.bannerLabel}>{message}</Text>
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
        <Text style={[styles.googleLabel, { color: theme.textHigh }]}>Continue with Google</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: space.m },
  input: { minHeight: tapTarget, borderRadius: radii.card, paddingHorizontal: space.l, fontSize: 17 },
  error: { color: danger, fontSize: 13, marginTop: space.xs, marginLeft: space.s },
  primary: { minHeight: tapTarget, borderRadius: radii.card, backgroundColor: accent, alignItems: 'center', justifyContent: 'center', marginTop: space.s },
  primaryLabel: { color: onAccent, fontSize: 16, fontWeight: '600' },
  link: { minHeight: tapTarget, alignItems: 'center', justifyContent: 'center' },
  linkLabel: { fontSize: 15 },
  banner: { position: 'absolute', top: space.s, left: space.l, right: space.l, padding: space.m, borderRadius: radii.card, backgroundColor: danger, zIndex: 1 },
  bannerLabel: { color: onAccent, fontSize: 14, textAlign: 'center' },
  heading: { marginBottom: space.xl },
  headingTitle: { fontSize: 28, fontWeight: '700' },
  headingLine: { fontSize: 16, lineHeight: 22, marginTop: space.s },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space.m, marginVertical: space.l },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerLabel: { fontSize: 13 },
  providers: { marginBottom: space.xs },
  dim: { opacity: 0.5 },
  apple: { height: tapTarget, width: '100%', marginBottom: space.m },
  google: { minHeight: tapTarget, borderRadius: radii.card, alignItems: 'center', justifyContent: 'center' },
  googleLabel: { fontSize: 16, fontWeight: '600' },
});
