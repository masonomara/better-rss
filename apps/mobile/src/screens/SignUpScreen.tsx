import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { authMessage, startEmailSignUp } from '../auth/account.ts';
import { pending } from '../auth/pending.ts';
import { AuthHeader, Divider, Field, LinkButton, PrimaryButton, ProviderButtons } from '../components/AuthParts.tsx';
import type { AuthParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

const MIN_PASSWORD = 8;

export function SignUpScreen({ navigation }: NativeStackScreenProps<AuthParams, 'SignUp'>) {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const address = email.trim();
    if (!address.includes('@')) return Alert.alert('Check your email', 'Enter a valid email address.');
    if (password.length < MIN_PASSWORD) return Alert.alert('Check your password', `Use at least ${MIN_PASSWORD} characters.`);
    setBusy(true);
    try {
      await startEmailSignUp(address);
      pending.setPassword(password);
      navigation.navigate('CheckEmail', { email: address, purpose: 'signup' });
    } catch (error) {
      Alert.alert('Could not sign up', error instanceof Error ? authMessage(error) : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <AuthHeader title="Keep your feeds" line="Your follows, likes and bookmarks come with you." />
      <ProviderButtons onDone={(outcome) => (outcome === 'signed_up' ? navigation.navigate('SetProfile') : navigation.getParent()?.goBack())} />
      <Divider />
      <Field value={email} onChangeText={setEmail} placeholder="Email" keyboardType="email-address" textContentType="emailAddress" />
      <View>
        <Field
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          secureTextEntry={!show}
          textContentType="newPassword"
        />
        <Pressable accessibilityRole="button" onPress={() => setShow(!show)} style={styles.toggle}>
          <Text style={{ color: theme.textMedium }}>{show ? 'Hide' : 'Show'}</Text>
        </Pressable>
      </View>
      <PrimaryButton label="Continue with email" busy={busy} onPress={submit} />
      <LinkButton label="Have an account? Log in" onPress={() => navigation.replace('LogIn')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.l },
  toggle: { position: 'absolute', right: space.l, top: 0, height: 44, justifyContent: 'center' },
});
