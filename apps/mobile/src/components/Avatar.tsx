import type { User } from '@supabase/supabase-js';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useProfile } from '../data/profile.ts';
import { useUser } from '../lib/session.ts';
import { clampLegibleSize } from '../theme/typography-spec.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Icon } from './Icon.tsx';

function providerPicture(user: User): string | null {
  for (const identity of user.identities ?? []) {
    if (identity.provider !== 'google') continue;
    const data = identity.identity_data;
    if (typeof data?.avatar_url === 'string') return data.avatar_url;
    if (typeof data?.picture === 'string') return data.picture;
  }
  return null;
}

const firstLetter = (word: string | undefined): string => [...(word ?? '')][0] ?? '';

function initialsOf(name: string | null | undefined): string | null {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const letters = words.length === 1 ? firstLetter(words[0]) : firstLetter(words[0]) + firstLetter(words.at(-1));
  return letters.toUpperCase();
}

export function Avatar({ size, avatarData, name }: { size: number; avatarData?: string | null; name?: string | null }) {
  const theme = useTheme();
  const user = useUser();
  const profile = useProfile().data;
  const account = user !== null && !user.is_anonymous;
  const customPicture = avatarData !== undefined ? avatarData : (profile?.avatar_data ?? null);
  const displayName = name !== undefined ? name : (profile?.preferred_name ?? null);
  const picture = account ? (customPicture ?? providerPicture(user)) : null;
  const initials = account ? (initialsOf(displayName) ?? initialsOf(user.email)) : null;
  const box = { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.surfaceOne };
  const fontSize = clampLegibleSize(size * 0.4);

  if (picture) return <Image accessibilityIgnoresInvertColors source={{ uri: picture }} style={box} />;
  return (
    <View style={[styles.center, box]}>
      {initials ? (
        <Text
          allowFontScaling={false}
          style={[styles.initials, { color: theme.textMedium, fontSize, lineHeight: Math.round(fontSize * 1.15) }]}
        >
          {initials}
        </Text>
      ) : (
        <Icon name="person" filled={false} color={theme.textMedium} size={size * 0.6} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  initials: { fontWeight: '600' },
});
