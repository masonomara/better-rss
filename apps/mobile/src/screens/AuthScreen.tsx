import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { AuthHeader, AuthPage, Divider, ProviderButtons, useBanner } from '../components/AuthParts.tsx';
import { Field, PrimaryButton } from '../components/FormControls.tsx';
import { authMessage, startEmail } from '../lib/session.ts';
import type { AuthParams } from '../navigation.tsx';

export function AuthScreen({ navigation }: NativeStackScreenProps<AuthParams, 'Continue'>) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const banner = useBanner();

  const submit = async () => {
    if (!email.includes('@')) return banner.show('Enter a valid email address.');
    banner.clear();
    setBusy(true);
    try {
      const start = await startEmail(email);
      navigation.navigate('Code', start);
    } catch (caught) {
      banner.show(authMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthPage message={banner.message}>
      <AuthHeader title="Keep your feeds" line="Sign up or log in. Your follows, likes and bookmarks come with you." />
      <ProviderButtons onDone={() => navigation.getParent()?.goBack()} onError={banner.show} />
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
    </AuthPage>
  );
}
