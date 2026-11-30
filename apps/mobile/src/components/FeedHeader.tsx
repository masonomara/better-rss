import type { FeedPage } from '@better-rss/core/api.ts';
import { healthLine } from '@better-rss/core/health-line.ts';
import { displaySection } from '@better-rss/core/section.ts';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFollowToggle, useIsFollowing } from '../data/follows.ts';
import { openInApp } from '../lib/safari.ts';
import { accent, danger, fonts, pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { FeedImage } from './FeedImage.tsx';
import { FollowButton } from './FollowButton.tsx';

const siteLabel = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

export function FeedHeader({ feed }: { feed: FeedPage }) {
  const theme = useTheme();
  const section = displaySection(feed.section);
  const following = useIsFollowing(feed.id);
  const toggle = useFollowToggle(feed, 'feed_page');
  const health = healthLine(feed.health, feed.last_success_at ? new Date(feed.last_success_at) : null, new Date());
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
      {feed.site_url ? (
        <Pressable
          accessibilityRole="link"
          accessibilityHint="Opens the website"
          onPress={() => feed.site_url && openInApp(feed.site_url)}
          style={({ pressed }) => [styles.site, pressed ? { opacity: pressedOpacity } : null]}
        >
          <Text style={[styles.siteLabel, { color: accent }]} numberOfLines={1}>
            {siteLabel(feed.site_url)} ›
          </Text>
        </Pressable>
      ) : null}
      {health ? (
        <View style={styles.health}>
          <Text style={[styles.healthText, { color: health.gone ? danger : theme.textMedium }]}>{health.text}</Text>
          {health.gone && following ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Unfollow ${feed.title}`}
              hitSlop={8}
              onPress={() => toggle(false)}
              style={({ pressed }) => [styles.unfollow, pressed ? { opacity: pressedOpacity } : null]}
            >
              <Text style={[styles.unfollowLabel, { color: accent }]}>Unfollow</Text>
            </Pressable>
          ) : null}
        </View>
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
  health: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: tapTarget, marginTop: space.s },
  healthText: { flex: 1, fontSize: 14 },
  unfollow: { minHeight: tapTarget, justifyContent: 'center', paddingLeft: space.m },
  unfollowLabel: { fontSize: 15, fontWeight: '600' },
  description: { fontSize: 15, lineHeight: 21, marginTop: space.m },
  site: { minHeight: tapTarget, justifyContent: 'center', alignSelf: 'flex-start', marginTop: space.xs },
  siteLabel: { fontSize: 15, fontWeight: '600' },
  skeleton: { width: 64, height: 64, borderRadius: 14 },
});
