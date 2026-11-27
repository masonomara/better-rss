import type { FeedCard } from '@better-rss/core/api.ts';
import { displaySection } from '@better-rss/core/section.ts';
import { StyleSheet, Text, View } from 'react-native';
import type { FollowSource } from '../lib/analytics.ts';
import { fonts, radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { FeedImage } from './FeedImage.tsx';
import { FollowButton } from './FollowButton.tsx';

export function FeedPreview({ feed, source = 'url' }: { feed: FeedCard; source?: FollowSource }) {
  const theme = useTheme();
  const section = displaySection(feed.section);

  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceOne }]}>
      <View style={styles.header}>
        <FeedImage feed={feed} size={56} />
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
      <FollowButton feed={feed} source={source} />
    </View>
  );
}

export function FeedPreviewSkeleton() {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceOne }]}>
      <View style={styles.header}>
        <View style={[styles.skeletonImage, { backgroundColor: theme.border }]} />
        <View style={styles.text}>
          <View style={[styles.bar, styles.barWide, { backgroundColor: theme.border }]} />
          <View style={[styles.bar, styles.barNarrow, { backgroundColor: theme.border }]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.card, padding: space.l, marginTop: space.l, marginHorizontal: space.l },
  header: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1, marginLeft: space.m },
  title: { fontFamily: fonts.title, fontSize: 18, fontWeight: '600', letterSpacing: -0.2 },
  section: { fontSize: 13, marginTop: space.xs },
  description: { fontSize: 15, lineHeight: 21, marginTop: space.m },
  skeletonImage: { width: 56, height: 56, borderRadius: 12 },
  bar: { height: 14, borderRadius: 7, marginBottom: space.s },
  barWide: { width: '60%' },
  barNarrow: { width: '35%' },
});
