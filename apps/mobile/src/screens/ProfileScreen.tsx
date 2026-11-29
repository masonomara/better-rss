import { useNavigation } from '@react-navigation/native';
import { needsAttention } from '@better-rss/core/health-line.ts';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { deleteAccount, logOut } from '../auth/account.ts';
import { Avatar } from '../components/Avatar.tsx';
import { FeedImage } from '../components/FeedImage.tsx';
import { useFollows } from '../data/follows.ts';
import { useProfile } from '../data/profile.ts';
import { setPrefs, usePrefs } from '../lib/prefs.ts';
import { WEB_URL } from '../lib/config.ts';
import { openInApp } from '../lib/safari.ts';
import { useUser } from '../lib/session.ts';
import { accent, danger, onAccent, pressedOpacity, radii, space, tapTarget, warning } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

function Row({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
    >
      <Text style={[styles.rowLabel, { color: theme.textHigh }]}>{label}</Text>
      <Text style={{ color: theme.textLow }}>›</Text>
    </Pressable>
  );
}

const PREVIEW = 6;

export function ProfileScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const user = useUser();
  const profile = useProfile().data;
  const follows = useFollows().data ?? [];
  const prefs = usePrefs();
  const account = user !== null && user.is_anonymous !== true;

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      {account ? (
        <View style={styles.header}>
          <Avatar size={72} />
          {profile?.nickname ? <Text style={[styles.name, { color: theme.textHigh }]}>{profile.nickname}</Text> : null}
          {profile ? <Text style={[styles.username, { color: theme.textMedium }]}>@{profile.username}</Text> : null}
        </View>
      ) : (
        <View style={[styles.guest, { backgroundColor: theme.surfaceOne }]}>
          <Text style={[styles.guestLine, { color: theme.textHigh }]}>Keep your feeds</Text>
          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Auth', { screen: 'Continue' })}
              style={({ pressed }) => [styles.primary, pressed ? { opacity: pressedOpacity } : null]}
            >
              <Text style={styles.primaryLabel}>Continue</Text>
            </Pressable>
          </View>
        </View>
      )}
      <View style={styles.group}>
        <Text style={[styles.heading, { color: theme.textMedium }]}>Feeds</Text>
        {follows.length === 0 ? (
          <Row label="No feeds yet. Find some in Explore" onPress={() => navigation.navigate('Tabs', { screen: 'Explore' })} />
        ) : (
          follows.slice(0, PREVIEW).map((feed) => (
            <Pressable
              key={feed.id}
              accessibilityRole="button"
              onPress={() => navigation.navigate('FeedPage', { feedId: feed.id })}
              style={({ pressed }) => [styles.row, styles.feedRow, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
            >
              <FeedImage feed={feed} size={32} />
              {needsAttention(feed.health) ? <View accessibilityLabel="Not updating" style={styles.dot} /> : null}
              <Text style={[styles.rowLabel, styles.grow, { color: theme.textHigh }]} numberOfLines={1}>
                {feed.title}
              </Text>
            </Pressable>
          ))
        )}
        {follows.length > 0 ? <Row label={`View all (${follows.length})`} onPress={() => navigation.navigate('Follows')} /> : null}
      </View>
      <View style={styles.group}>
        <View style={[styles.row, { borderColor: theme.border }]}>
          <Text style={[styles.rowLabel, { color: theme.textHigh }]}>Tag chips</Text>
          <Switch
            accessibilityLabel="Tag chips above the timeline"
            value={prefs.tag_chips}
            onValueChange={(value) => setPrefs({ tag_chips: value })}
            trackColor={{ true: accent }}
          />
        </View>
      </View>
      <View style={styles.group}>
        <Row label="What is RSS?" onPress={() => openInApp(`${WEB_URL}/rss`)} />
        <Row label="Privacy" onPress={() => openInApp(`${WEB_URL}/privacy`)} />
        <Row label="Terms" onPress={() => openInApp(`${WEB_URL}/terms`)} />
      </View>
      {account ? (
        <View style={styles.group}>
          <Row label="Log out" onPress={() => logOut()} />
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              Alert.alert('Delete your account?', "Your feeds, bookmarks and likes are deleted. This can't be undone.", [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => deleteAccount() },
              ])
            }
            style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
          >
            <Text style={[styles.rowLabel, styles.danger]}>Delete account</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxl },
  header: { alignItems: 'center', paddingVertical: space.xl },
  name: { fontSize: 20, fontWeight: '600', marginTop: space.m },
  username: { fontSize: 15, marginTop: space.xs },
  guest: { margin: space.l, padding: space.l, borderRadius: radii.card },
  guestLine: { fontSize: 17, fontWeight: '600' },
  buttons: { flexDirection: 'row', gap: space.m, marginTop: space.l },
  primary: { flex: 1, minHeight: tapTarget, borderRadius: radii.card, backgroundColor: accent, alignItems: 'center', justifyContent: 'center' },
  primaryLabel: { color: onAccent, fontSize: 16, fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: warning },
  group: { marginTop: space.l },
  heading: { fontSize: 13, fontWeight: '600', paddingHorizontal: space.l, paddingBottom: space.s },
  feedRow: { gap: space.m, justifyContent: 'flex-start' },
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: tapTarget + space.s, paddingHorizontal: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  rowLabel: { fontSize: 17 },
  danger: { color: danger },
});
