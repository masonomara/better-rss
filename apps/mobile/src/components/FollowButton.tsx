import type { FeedCard } from '@better-rss/core/api.ts';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useFollowToggle, useIsFollowing } from '../data/follows.ts';
import type { FollowSource } from '../lib/analytics.ts';
import { accent, onAccent, pressedOpacity, radii, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function FollowButton({ feed, source, compact }: { feed: FeedCard; source: FollowSource; compact?: boolean }) {
  const theme = useTheme();
  const following = useIsFollowing(feed.id);
  const toggle = useFollowToggle(feed, source);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${following ? 'Unfollow' : 'Follow'} ${feed.title}`}
      onPress={() => toggle(!following)}
      style={({ pressed }) => [
        compact ? styles.compact : styles.full,
        { backgroundColor: following ? theme.border : accent },
        pressed ? { opacity: pressedOpacity } : null,
      ]}
    >
      <Text style={[compact ? styles.compactLabel : styles.fullLabel, { color: following ? theme.textHigh : onAccent }]}>
        {following ? 'Following' : 'Follow'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  full: { minHeight: tapTarget, borderRadius: radii.card, alignItems: 'center', justifyContent: 'center', marginTop: space.l },
  fullLabel: { fontSize: 16, fontWeight: '600' },
  compact: { minHeight: 32, minWidth: 84, borderRadius: 16, paddingHorizontal: space.m, alignItems: 'center', justifyContent: 'center' },
  compactLabel: { fontSize: 14, fontWeight: '600' },
});
