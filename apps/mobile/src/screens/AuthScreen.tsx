import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { authMessage, startEmail } from '../auth/account.ts';
import { AuthHeader, Banner, Divider, Field, PrimaryButton, ProviderButtons } from '../components/AuthParts.tsx';
import type { AuthParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function AuthScreen({ navigation }: NativeStackScreenProps<AuthParams, 'Continue'>) {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fail = (message: string) => {
    setError(message);
    setTimeout(() => setError(null), 5000);
  };

  const submit = async () => {
    if (!email.includes('@')) return fail('Enter a valid email address.');
    setError(null);
    setBusy(true);
    try {
      const start = await startEmail(email);
      navigation.navigate('Code', start);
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
        <AuthHeader title="Keep your feeds" line="Sign up or log in. Your follows, likes and bookmarks come with you." />
        <ProviderButtons
          onDone={(outcome) => (outcome === 'signed_up' ? navigation.navigate('SetProfile') : navigation.getParent()?.goBack())}
          onError={fail}
        />
        <Divider />
        <Field
          value={email}
          onChangeText={setEmail}
          placeholder="Email"
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <PrimaryButton label="Continue" busy={busy} onPress={submit} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.l },
});
