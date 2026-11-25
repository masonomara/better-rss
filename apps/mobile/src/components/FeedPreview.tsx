import type { FeedCard } from '@better-rss/core/api.ts';
import { displaySection } from '@better-rss/core/title.ts';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFollowToggle, useIsFollowing } from '../data/follows.ts';
import { accent, fonts, pressedOpacity, radii, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function FeedPreview({ feed }: { feed: FeedCard }) {
  const theme = useTheme();
  const following = useIsFollowing(feed.id);
  const toggle = useFollowToggle(feed);
  const section = displaySection(feed.section);

  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceOne }]}>
      <View style={styles.header}>
        {feed.image_url ? (
          <Image source={{ uri: feed.image_url }} style={styles.image} />
        ) : (
          <View style={[styles.image, styles.placeholder, { backgroundColor: theme.border }]}>
            <Text style={[styles.letter, { color: theme.textMedium }]}>{feed.title.slice(0, 1).toUpperCase()}</Text>
          </View>
        )}
        <View style={styles.text}>
          <Text style={[styles.title, { color: theme.textHigh }]} numberOfLines={2}>
            {feed.title}
          </Text>
          {section ? (
            <Text style={[styles.section, { color: theme.textMedium }]} numberOfLines={1}>
              {section}
            </Text>
          ) : null}
        </View>
      </View>
      {feed.description ? (
        <Text style={[styles.description, { color: theme.textMedium }]} numberOfLines={3}>
          {feed.description}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => toggle(!following)}
        style={({ pressed }) => [
          styles.follow,
          following ? { backgroundColor: theme.border } : { backgroundColor: accent },
          pressed ? { opacity: pressedOpacity } : null,
        ]}
      >
        <Text style={[styles.followLabel, following ? { color: theme.textHigh } : styles.followLabelOn]}>
          {following ? 'Following' : 'Follow'}
        </Text>
      </Pressable>
    </View>
  );
}

export function FeedPreviewSkeleton() {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceOne }]}>
      <View style={styles.header}>
        <View style={[styles.image, { backgroundColor: theme.border }]} />
        <View style={styles.text}>
          <View style={[styles.bar, styles.barWide, { backgroundColor: theme.border }]} />
          <View style={[styles.bar, styles.barNarrow, { backgroundColor: theme.border }]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.card, padding: space.l, marginTop: space.l },
  header: { flexDirection: 'row', alignItems: 'center' },
  image: { width: 56, height: 56, borderRadius: 12 },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: fonts.title, fontSize: 24, fontWeight: '600' },
  text: { flex: 1, marginLeft: space.m },
  title: { fontFamily: fonts.title, fontSize: 18, fontWeight: '600', letterSpacing: -0.2 },
  section: { fontSize: 13, marginTop: space.xs },
  description: { fontSize: 15, lineHeight: 21, marginTop: space.m },
  follow: { minHeight: tapTarget, borderRadius: radii.card, alignItems: 'center', justifyContent: 'center', marginTop: space.l },
  followLabel: { fontSize: 16, fontWeight: '600' },
  followLabelOn: { color: '#FFFFFF' },
  bar: { height: 14, borderRadius: 7, marginBottom: space.s },
  barWide: { width: '60%' },
  barNarrow: { width: '35%' },
});
