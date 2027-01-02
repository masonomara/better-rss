import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { AppText } from '../components/AppText.tsx';
import { AuthHeader, AuthPage, useBanner } from '../components/AuthParts.tsx';
import { Field, LinkButton, PrimaryButton } from '../components/FormControls.tsx';
import { authMessage, finishEmail, resendCode } from '../lib/session.ts';
import type { AuthParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

export function CodeScreen({ navigation, route }: NativeStackScreenProps<AuthParams, 'Code'>) {
  const start = route.params;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const banner = useBanner();
  const [wait, setWait] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const submit = async (value: string) => {
    if (busy || value.length < CODE_LENGTH) return;
    banner.clear();
    setBusy(true);
    try {
      await finishEmail(start, value);
      navigation.getParent()?.goBack();
    } catch (caught) {
      setCode('');
      banner.show(authMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    try {
      await resendCode(start);
      setWait(RESEND_SECONDS);
    } catch (caught) {
      banner.show(authMessage(caught));
    }
  };

  return (
    <AuthPage message={banner.message}>
      <AuthHeader title="Check your email" line={`Enter the 6-digit code we sent to ${start.email}.`} />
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
        <AppText role="subheadline" tabular tone="low" style={styles.wait}>
          {`Send a new code in ${wait}s`}
        </AppText>
      ) : (
        <LinkButton label="Send a new code" onPress={resend} />
      )}
    </AuthPage>
  );
}

const styles = StyleSheet.create({
  wait: { textAlign: 'center', paddingVertical: space.m },
});
