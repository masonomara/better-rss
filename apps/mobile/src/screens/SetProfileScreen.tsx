import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { pending } from '../auth/pending.ts';
import { AppText } from '../components/AppText.tsx';
import { Field, PrimaryButton } from '../components/AuthParts.tsx';
import { profileKey } from '../data/profile.ts';
import { useDebounced } from '../lib/use-debounced.ts';
import { supabase } from '../lib/supabase.ts';
import type { AuthParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

const USERNAME = /^[a-z0-9_]{3,20}$/;

export function SetProfileScreen({ navigation }: NativeStackScreenProps<AuthParams, 'SetProfile'>) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState(() => pending.takeName());
  const [available, setAvailable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const settled = useDebounced(username, 300);
  const valid = USERNAME.test(username);

  useEffect(() => {
    if (!USERNAME.test(settled)) {
      setAvailable(null);
      return;
    }
    let current = true;
    supabase.rpc('username_available', { p_username: settled }).then(({ data }) => {
      if (current) setAvailable(data ?? null);
    });
    return () => {
      current = false;
    };
  }, [settled]);

  const hint = !username
    ? null
    : !valid
      ? 'Use 3–20 lowercase letters, numbers or _.'
      : settled === username && available === false
        ? 'That username is taken.'
        : null;

  const save = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('set_profile', { p_username: username, p_nickname: nickname });
    setBusy(false);
    if (error) {
      Alert.alert(
        'Could not save',
        error.code === '23505' ? 'That username is taken.' : error.code === '22023' ? 'Use 3–20 lowercase letters, numbers or _.' : 'Something went wrong. Try again.',
      );
      return;
    }
    pending.clear();
    await queryClient.invalidateQueries({ queryKey: profileKey });
    navigation.getParent()?.goBack();
  };

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <AppText role="title1" emphasized tone="high" accessibilityRole="header" style={styles.title}>
        Choose a username
      </AppText>
      <Field
        value={username}
        onChangeText={(value) => setUsername(value.toLowerCase())}
        placeholder="Username"
        textContentType="username"
        autoFocus
        error={hint}
      />
      <Field value={nickname} onChangeText={setNickname} placeholder="Nickname (optional)" autoCapitalize="words" autoCorrect />
      <PrimaryButton label="Done" busy={busy} onPress={() => (valid && available !== false ? save() : undefined)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.l },
  title: { marginBottom: space.l },
});
