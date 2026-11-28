import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { authMessage, logInWithEmail } from '../auth/account.ts';
import { AuthHeader, Banner, Divider, Field, LinkButton, PrimaryButton, ProviderButtons } from '../components/AuthParts.tsx';
import type { AuthParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function LogInScreen({ navigation }: NativeStackScreenProps<AuthParams, 'LogIn'>) {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fail = (message: string) => {
    setError(message);
    setTimeout(() => setError(null), 5000);
  };

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      await logInWithEmail(email.trim(), password);
      navigation.getParent()?.goBack();
    } catch (caught) {
      fail(caught instanceof Error ? authMessage(caught) : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Banner message={error} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AuthHeader title="Welcome back" line="Log in to the account you already have." />
        <ProviderButtons onDone={() => navigation.getParent()?.goBack()} onError={fail} />
        <Divider />
        <Field value={email} onChangeText={setEmail} placeholder="Email" keyboardType="email-address" textContentType="emailAddress" />
        <View>
          <Field
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            secureTextEntry={!show}
            textContentType="password"
            error={error}
          />
          <Pressable accessibilityRole="button" onPress={() => setShow(!show)} style={styles.toggle}>
            <Text style={{ color: theme.textMedium }}>{show ? 'Hide' : 'Show'}</Text>
          </Pressable>
        </View>
        <PrimaryButton label="Log in" busy={busy} onPress={submit} />
        <LinkButton label="Forgot your password?" onPress={() => navigation.navigate('ForgotPassword')} />
        <LinkButton label="New here? Sign up" onPress={() => navigation.replace('SignUp')} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.l, paddingTop: space.xxl },
  toggle: { position: 'absolute', right: space.l, top: 0, height: 44, justifyContent: 'center' },
});
