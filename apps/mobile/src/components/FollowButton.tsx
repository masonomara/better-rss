import { Pressable, StyleSheet } from 'react-native';
import { useFollowToggle, useIsFollowing } from '../data/follows.ts';
import type { FollowSource } from '../lib/analytics.ts';
import type { FeedCard } from '../lib/api.ts';
import { accent, pressedOpacity, radii, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';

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
      <AppText
        role={compact ? 'footnote' : 'headline'}
        emphasized
        chrome={compact}
        tone={following ? 'high' : 'onAccent'}
      >
        {following ? 'Following' : 'Follow'}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  full: {
    minHeight: tapTarget,
    borderRadius: radii.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.l,
  },
  compact: {
    minHeight: 32,
    minWidth: 84,
    borderRadius: 16,
    paddingHorizontal: space.m,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
