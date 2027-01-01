import { AppleButton, appleAuth } from '@invertase/react-native-apple-authentication';
import { type ReactNode, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { authMessage, continueWith } from '../lib/session.ts';
import { danger, dimWhenPressed, radii, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';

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

function Banner({ message }: { message: string | null }) {
  return message ? (
    <View accessibilityRole="alert" style={styles.banner}>
      <AppText role="subheadline" emphasized tone="onAccent" style={styles.bannerLabel}>
        {message}
      </AppText>
    </View>
  ) : null;
}

/** A sign-in screen: an error banner pinned over a scrolling form. */
export function AuthPage({ message, children }: { message: string | null; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Banner message={message} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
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

export function ProviderButtons({ onDone, onError }: { onDone: () => void; onError?: (message: string) => void }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);

  const run = async (provider: 'apple' | 'google') => {
    setBusy(true);
    try {
      await continueWith(provider);
      onDone();
    } catch (error) {
      if (error instanceof Error && !/cancel/i.test(error.message)) {
        (onError ?? ((message) => Alert.alert('Could not continue', message)))(authMessage(error));
      }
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
          onPress={() => run('apple')}
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => run('google')}
        style={dimWhenPressed(styles.google, { backgroundColor: theme.surfaceOne })}
      >
        <AppText role="headline" tone="high">
          Continue with Google
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.l },
  banner: {
    position: 'absolute',
    top: space.s,
    left: space.l,
    right: space.l,
    padding: space.m,
    borderRadius: radii.card,
    backgroundColor: danger,
    zIndex: 1,
  },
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
