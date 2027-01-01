import { useNavigation } from '@react-navigation/native';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { AppText, Disclosure } from '../components/AppText.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { DisclosureRow } from '../components/DisclosureRow.tsx';
import { FeedImage } from '../components/FeedImage.tsx';
import { PrivateBadge } from '../components/PrivateBadge.tsx';
import { useFollows } from '../data/follows.ts';
import { useProfile } from '../data/profile.ts';
import { WEB_URL } from '../lib/config.ts';
import { needsAttention } from '../lib/health-line.ts';
import { setPrefs, usePrefs } from '../lib/prefs.ts';
import { openInApp } from '../lib/safari.ts';
import { deleteAccount, logOut, useUser } from '../lib/session.ts';
import { accent, pressedOpacity, radii, space, tapTarget, warning } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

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
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('ProfileSettings')}
          style={({ pressed }) => [
            styles.accountRow,
            { borderColor: theme.border },
            pressed ? { opacity: pressedOpacity } : null,
          ]}
        >
          <Avatar size={56} />
          <View style={styles.accountText}>
            {profile?.preferred_name ? (
              <>
                <AppText role="title3" emphasized tone="high" numberOfLines={1}>
                  {profile.preferred_name}
                </AppText>
                {user.email ? (
                  <AppText role="subheadline" tone="medium" numberOfLines={1}>
                    {user.email}
                  </AppText>
                ) : null}
              </>
            ) : (
              <AppText role="headline" tone="high" numberOfLines={1}>
                {user.email ?? 'Profile'}
              </AppText>
            )}
          </View>
          <Disclosure />
        </Pressable>
      ) : (
        <View style={[styles.guest, { backgroundColor: theme.surfaceOne }]}>
          <AppText role="headline" tone="high">
            Keep your feeds
          </AppText>
          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Auth', { screen: 'Continue' })}
              style={({ pressed }) => [styles.primary, pressed ? { opacity: pressedOpacity } : null]}
            >
              <AppText role="headline" tone="onAccent">
                Continue
              </AppText>
            </Pressable>
          </View>
        </View>
      )}
      <View style={styles.group}>
        <AppText role="footnote" emphasized tone="medium" accessibilityRole="header" style={styles.heading}>
          Feeds
        </AppText>
        {follows.length === 0 ? (
          <DisclosureRow
            label="No feeds yet. Find some in Explore"
            onPress={() => navigation.navigate('Tabs', { screen: 'Explore' })}
          />
        ) : (
          follows.slice(0, PREVIEW).map((feed) => (
            <Pressable
              key={feed.id}
              accessibilityRole="button"
              onPress={() => navigation.navigate('FeedPage', { feedId: feed.id })}
              style={({ pressed }) => [
                styles.row,
                styles.feedRow,
                { borderColor: theme.border },
                pressed ? { opacity: pressedOpacity } : null,
              ]}
            >
              <FeedImage feed={feed} size={32} />
              {needsAttention(feed.health) ? <View accessibilityLabel="Not updating" style={styles.dot} /> : null}
              <AppText role="body" tone="high" style={styles.grow} numberOfLines={1}>
                {feed.title}
              </AppText>
              {feed.is_private ? <PrivateBadge /> : null}
            </Pressable>
          ))
        )}
        {follows.length > 0 ? (
          <DisclosureRow label={`View all (${follows.length})`} onPress={() => navigation.navigate('Follows')} />
        ) : null}
      </View>
      <View style={styles.group}>
        <View style={[styles.row, { borderColor: theme.border }]}>
          <AppText role="body" tone="high">
            Tag chips
          </AppText>
          <Switch
            accessibilityLabel="Tag chips above the timeline"
            value={prefs.tag_chips}
            onValueChange={(value) => setPrefs({ tag_chips: value })}
            trackColor={{ true: accent }}
          />
        </View>
        <View style={[styles.row, { borderColor: theme.border }]}>
          <AppText role="body" tone="high">
            Show YouTube Shorts
          </AppText>
          <Switch
            accessibilityLabel="Show YouTube Shorts in the timeline"
            value={prefs.show_shorts}
            onValueChange={(value) => setPrefs({ show_shorts: value })}
            trackColor={{ true: accent }}
          />
        </View>
      </View>
      <View style={styles.group}>
        <DisclosureRow label="What is RSS?" onPress={() => openInApp(`${WEB_URL}/rss`)} />
        <DisclosureRow label="Privacy" onPress={() => openInApp(`${WEB_URL}/privacy`)} />
        <DisclosureRow label="Terms" onPress={() => openInApp(`${WEB_URL}/terms`)} />
      </View>
      {account ? (
        <View style={styles.group}>
          <DisclosureRow label="Log out" onPress={() => logOut()} />
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              Alert.alert(
                'Delete your account?',
                "Your feeds, bookmarks and likes are deleted. This can't be undone.",
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: () => deleteAccount() },
                ],
              )
            }
            style={({ pressed }) => [
              styles.row,
              { borderColor: theme.border },
              pressed ? { opacity: pressedOpacity } : null,
            ]}
          >
            <AppText role="body" tone="danger">
              Delete account
            </AppText>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxl },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingVertical: space.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  accountText: { flex: 1, gap: 2 },
  guest: { margin: space.l, padding: space.l, borderRadius: radii.card },
  buttons: { flexDirection: 'row', gap: space.m, marginTop: space.l },
  primary: {
    flex: 1,
    minHeight: tapTarget,
    borderRadius: radii.card,
    backgroundColor: accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: warning },
  group: { marginTop: space.l },
  heading: { paddingHorizontal: space.l, paddingBottom: space.s },
  feedRow: { gap: space.m, justifyContent: 'flex-start' },
  grow: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: tapTarget + space.s,
    paddingHorizontal: space.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
