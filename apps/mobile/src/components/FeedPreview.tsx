import type { FeedCard } from '../lib/api.ts';
import { displaySection } from '../lib/section.ts';
import { StyleSheet, View } from 'react-native';
import type { FollowSource } from '../lib/analytics.ts';
import { radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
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
          <View style={styles.titleRow}>
            <AppText role="title3" emphasized tone="high" numberOfLines={2} style={styles.title}>
              {feed.title}
            </AppText>
            {feed.is_private ? (
              <View style={[styles.badge, { borderColor: theme.border }]}>
                <AppText role="caption1" emphasized tone="medium" chrome>
                  Private
                </AppText>
              </View>
            ) : null}
          </View>
          {section ? (
            <AppText role="footnote" tone="medium" style={styles.section} numberOfLines={1}>
              {section}
            </AppText>
          ) : null}
        </View>
      </View>
      {feed.description ? (
        <AppText role="subheadline" tone="medium" style={styles.description} numberOfLines={3}>
          {feed.description}
        </AppText>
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  title: { flexShrink: 1 },
  badge: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: space.s, paddingVertical: 2 },
  section: { marginTop: space.xs },
  description: { marginTop: space.m },
  skeletonImage: { width: 56, height: 56, borderRadius: 12 },
  bar: { height: 14, borderRadius: 7, marginBottom: space.s },
  barWide: { width: '60%' },
  barNarrow: { width: '35%' },
});
