import { relativeAge } from '@better-rss/core/relative-age.ts';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ensureGuest, supabase } from '../lib/supabase.ts';
import { radii, space, themes } from '../theme/tokens.ts';
import { appleCredential, googleCredential, type ProviderCredential } from './credentials.ts';
import { linkEmail, linkToGuest, sendAppleCode, setPassword, signInAndMerge } from './link.ts';

const theme = themes.white;
const FOLLOW_COUNT = 2;

async function followTwoFeeds(): Promise<string> {
  const feeds = await supabase.from('feeds').select('id').limit(FOLLOW_COUNT);
  if (feeds.error) throw feeds.error;
  const inserted = await supabase.from('follows').upsert(feeds.data.map((feed) => ({ feed_id: feed.id })));
  if (inserted.error) throw inserted.error;
  const mine = await supabase.from('follows').select('feed_id');
  return `following ${mine.data?.length ?? 0} feeds`;
}

async function whoAmI(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  const identities = data.user?.identities?.map((identity) => identity.provider).join(',') ?? '';
  return `user ${data.user?.id}, anonymous=${data.user?.is_anonymous}, identities=[${identities}]`;
}

export function SpikeScreen() {
  const started = useRef(new Date());
  const [log, setLog] = useState<string[]>([]);
  const [apple, setApple] = useState<ProviderCredential | null>(null);

  const run = (label: string, action: () => Promise<string>) => async () => {
    const stamp = `[${relativeAge(started.current, new Date())}] ${label}`;
    try {
      const result = await action();
      setLog((lines) => [`${stamp}: ${result}`, ...lines]);
    } catch (error) {
      setLog((lines) => [`${stamp} FAILED: ${error instanceof Error ? `${error.name} ${error.message}` : String(error)}`, ...lines]);
    }
  };

  const withApple = (use: (credential: ProviderCredential) => Promise<string>) => async () => {
    const credential = await appleCredential();
    setApple(credential);
    return use(credential);
  };

  const buttons: [string, () => Promise<string>][] = [
    ['1 Guest session', async () => `guest ${await ensureGuest()}`],
    ['1 Follow 2 feeds', followTwoFeeds],
    ['Who am I', whoAmI],
    ['2 Link Apple', withApple(linkToGuest)],
    ['3 Link Google', async () => linkToGuest(await googleCredential())],
    ['4 Apple: sign in + merge', withApple(signInAndMerge)],
    ['5 Google: sign in + merge', async () => signInAndMerge(await googleCredential())],
    ['6 Link email', () => linkEmail('spike@example.com')],
    ['6 Set password', () => setPassword('correct horse battery')],
    ['7 Send Apple code', async () => (apple?.authorizationCode ? sendAppleCode(apple.authorizationCode) : 'sign in with Apple first')],
    ['Sign out', async () => `${(await supabase.auth.signOut()).error?.message ?? 'signed out'}`],
  ];

  return (
    <View style={styles.screen}>
      <ScrollView horizontal={false} contentContainerStyle={styles.buttons}>
        {buttons.map(([label, action]) => (
          <Pressable key={label} onPress={run(label, action)} style={styles.button}>
            <Text style={styles.buttonText}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView style={styles.log}>
        {log.map((line, index) => (
          <Text key={`${index}-${line}`} style={styles.line}>
            {line}
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background, paddingTop: space.xxl },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, padding: space.m },
  button: { backgroundColor: theme.surfaceOne, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: radii.card, paddingHorizontal: space.m, paddingVertical: space.s },
  buttonText: { color: theme.textHigh },
  log: { flex: 1, padding: space.m },
  line: { color: theme.textMedium, marginBottom: space.s, fontSize: 12 },
});
