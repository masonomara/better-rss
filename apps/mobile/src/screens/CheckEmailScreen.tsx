import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { authMessage, finishEmailSignUp, resetPassword, sendPasswordCode, startEmailSignUp } from '../auth/account.ts';
import { pending } from '../auth/pending.ts';
import { Field, LinkButton, PrimaryButton } from '../components/AuthParts.tsx';
import type { AuthParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

const MIN_PASSWORD = 8;

export function CheckEmailScreen({ navigation, route }: NativeStackScreenProps<AuthParams, 'CheckEmail'>) {
  const theme = useTheme();
  const { email, purpose } = route.params;
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const message = (error: Error | string) => (typeof error === 'string' ? error : authMessage(error));

  const submit = async () => {
    if (code.length < 6) return Alert.alert('Check your code', 'Enter the 6-digit code from the email.');
    if (purpose === 'reset' && password.length < MIN_PASSWORD) return Alert.alert('Check your password', `Use at least ${MIN_PASSWORD} characters.`);
    setBusy(true);
    try {
      if (purpose === 'signup') {
        await finishEmailSignUp(email, code, pending.takePassword());
        navigation.navigate('SetProfile');
      } else {
        await resetPassword(email, code, password);
        navigation.getParent()?.goBack();
      }
    } catch (error) {
      Alert.alert('Could not continue', error instanceof Error ? message(error) : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    try {
      if (purpose === 'signup') await startEmailSignUp(email);
      else await sendPasswordCode(email);
      Alert.alert('Check your email', 'We sent a new code.');
    } catch (error) {
      Alert.alert('Could not send a code', error instanceof Error ? message(error) : 'Something went wrong. Try again.');
    }
  };

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={[styles.title, { color: theme.textHigh }]}>Check your email</Text>
      <Text style={[styles.line, { color: theme.textMedium }]}>We sent a 6-digit code to {email}.</Text>
      <Field
        value={code}
        onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
        placeholder="Code"
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoFocus
      />
      {purpose === 'reset' ? (
        <Field value={password} onChangeText={setPassword} placeholder="New password" secureTextEntry textContentType="newPassword" />
      ) : null}
      <PrimaryButton label={purpose === 'signup' ? 'Continue' : 'Reset password'} busy={busy} onPress={submit} />
      <LinkButton label="Send a new code" onPress={resend} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.l },
  title: { fontSize: 24, fontWeight: '600' },
  line: { fontSize: 15, marginTop: space.s, marginBottom: space.l },
});
