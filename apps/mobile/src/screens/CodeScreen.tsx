import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { authMessage, finishEmail, resendCode } from '../auth/account.ts';
import { Banner, Field, LinkButton, PrimaryButton } from '../components/AuthParts.tsx';
import type { AuthParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

export function CodeScreen({ navigation, route }: NativeStackScreenProps<AuthParams, 'Code'>) {
  const theme = useTheme();
  const start = route.params;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const fail = (message: string) => {
    setError(message);
    setTimeout(() => setError(null), 5000);
  };

  const submit = async (value: string) => {
    if (busy || value.length < CODE_LENGTH) return;
    setError(null);
    setBusy(true);
    try {
      const outcome = await finishEmail(start, value);
      if (outcome === 'signed_up') navigation.navigate('SetProfile');
      else navigation.getParent()?.goBack();
    } catch (caught) {
      setCode('');
      fail(caught instanceof Error ? authMessage(caught) : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    try {
      await resendCode(start);
      setWait(RESEND_SECONDS);
    } catch (caught) {
      fail(caught instanceof Error ? authMessage(caught) : 'Something went wrong. Try again.');
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Banner message={error} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: theme.textHigh }]}>
          Check your email
        </Text>
        <Text style={[styles.line, { color: theme.textMedium }]}>Enter the 6-digit code we sent to {start.email}.</Text>
        <Field
          value={code}
          onChangeText={(value) => {
            const digits = value.replace(/\D/g, '').slice(0, CODE_LENGTH);
            setCode(digits);
            if (digits.length === CODE_LENGTH) submit(digits);
          }}
          placeholder="Code"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus
        />
        <PrimaryButton label="Continue" busy={busy} onPress={() => submit(code)} />
        {wait > 0 ? (
          <Text style={[styles.wait, { color: theme.textLow }]}>{`Send a new code in ${wait}s`}</Text>
        ) : (
          <LinkButton label="Send a new code" onPress={resend} />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.l },
  title: { fontSize: 28, fontWeight: '700' },
  line: { fontSize: 16, lineHeight: 22, marginTop: space.s, marginBottom: space.xl },
  wait: { textAlign: 'center', fontSize: 15, paddingVertical: space.m },
});
