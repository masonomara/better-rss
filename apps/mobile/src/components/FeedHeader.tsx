import type { FeedPage } from '@better-rss/core/api.ts';
import { displaySection } from '@better-rss/core/section.ts';
import { StyleSheet, Text, View } from 'react-native';
import { fonts, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { FeedImage } from './FeedImage.tsx';
import { FollowButton } from './FollowButton.tsx';

export function FeedHeader({ feed }: { feed: FeedPage }) {
  const theme = useTheme();
  const section = displaySection(feed.section);
  return (
    <View style={[styles.header, { borderColor: theme.border }]}>
      <FeedImage feed={feed} size={64} />
      <Text style={[styles.title, { color: theme.textHigh }]}>{feed.title}</Text>
      {section ? <Text style={[styles.section, { color: theme.textMedium }]}>{section}</Text> : null}
      {feed.description ? (
        <Text style={[styles.description, { color: theme.textMedium }]} numberOfLines={4}>
          {feed.description}
        </Text>
      ) : null}
      <FollowButton feed={feed} source="feed_page" />
    </View>
  );
}

export function FeedHeaderSkeleton() {
  const theme = useTheme();
  return (
    <View style={styles.header}>
      <View style={[styles.skeleton, { backgroundColor: theme.border }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { padding: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontFamily: fonts.title, fontSize: 24, fontWeight: '600', marginTop: space.m },
  section: { fontSize: 14, marginTop: space.xs },
  description: { fontSize: 15, lineHeight: 21, marginTop: space.m },
  skeleton: { width: 64, height: 64, borderRadius: 14 },
});
