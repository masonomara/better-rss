import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { authMessage, sendPasswordCode } from '../auth/account.ts';
import { Field, PrimaryButton } from '../components/AuthParts.tsx';
import type { AuthParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function ForgotPasswordScreen({ navigation }: NativeStackScreenProps<AuthParams, 'ForgotPassword'>) {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const address = email.trim();
    if (!address.includes('@')) return Alert.alert('Check your email', 'Enter a valid email address.');
    setBusy(true);
    try {
      await sendPasswordCode(address);
      navigation.navigate('CheckEmail', { email: address, purpose: 'reset' });
    } catch (error) {
      Alert.alert('Could not send the code', error instanceof Error ? authMessage(error) : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Field value={email} onChangeText={setEmail} placeholder="Email" keyboardType="email-address" textContentType="emailAddress" />
      <PrimaryButton label="Send" busy={busy} onPress={send} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { padding: space.l } });
