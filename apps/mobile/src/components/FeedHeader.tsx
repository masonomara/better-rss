import type { FeedPage } from '../lib/api.ts';
import { healthLine } from '../lib/health-line.ts';
import { displaySection } from '../lib/section.ts';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFollowToggle, useIsFollowing } from '../data/follows.ts';
import { openInApp } from '../lib/safari.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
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
      <View style={styles.titleRow}>
        <AppText role="title2" emphasized tone="high" accessibilityRole="header" style={styles.title}>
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
        <AppText role="subheadline" tone="medium" style={styles.section}>
          {section}
        </AppText>
      ) : null}
      {feed.description ? (
        <AppText role="subheadline" tone="medium" style={styles.description} numberOfLines={4}>
          {feed.description}
        </AppText>
      ) : null}
      {feed.site_url ? (
        <Pressable
          accessibilityRole="link"
          accessibilityHint="Opens the website"
          onPress={() => feed.site_url && openInApp(feed.site_url)}
          style={({ pressed }) => [styles.site, pressed ? { opacity: pressedOpacity } : null]}
        >
          <AppText role="subheadline" emphasized tone="accent" numberOfLines={1}>
            {siteLabel(feed.site_url)} ›
          </AppText>
        </Pressable>
      ) : null}
      {health ? (
        <View style={styles.health}>
          <AppText role="footnote" tone={health.gone ? 'danger' : 'medium'} style={styles.healthText}>
            {health.text}
          </AppText>
          {health.gone && following ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Unfollow ${feed.title}`}
              hitSlop={8}
              onPress={() => toggle(false)}
              style={({ pressed }) => [styles.unfollow, pressed ? { opacity: pressedOpacity } : null]}
            >
              <AppText role="subheadline" emphasized tone="accent">
                Unfollow
              </AppText>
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, marginTop: space.m, flexWrap: 'wrap' },
  title: { flexShrink: 1 },
  badge: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: space.s, paddingVertical: 2 },
  section: { marginTop: space.xs },
  health: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: tapTarget, marginTop: space.s },
  healthText: { flex: 1 },
  unfollow: { minHeight: tapTarget, justifyContent: 'center', paddingLeft: space.m },
  description: { marginTop: space.m },
  site: { minHeight: tapTarget, justifyContent: 'center', alignSelf: 'flex-start', marginTop: space.xs },
  skeleton: { width: 64, height: 64, borderRadius: 14 },
});
