import type { FeedCard } from '../lib/api.ts';
import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, View } from 'react-native';
import type { FollowSource } from '../lib/analytics.ts';
import { pressedOpacity, radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
import { FeedImage } from './FeedImage.tsx';
import { FollowButton } from './FollowButton.tsx';

const TILE_WIDTH = 150;

export function FeedTile({ feed, source }: { feed: FeedCard; source: FollowSource }) {
  const theme = useTheme();
  const navigation = useNavigation();
  return (
    <View style={[styles.tile, { backgroundColor: theme.surfaceOne }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={feed.title}
        onPress={() => navigation.navigate('FeedPage', { feedId: feed.id })}
        style={({ pressed }) => (pressed ? { opacity: pressedOpacity } : null)}
      >
        <FeedImage feed={feed} size={56} />
        <AppText role="subheadline" emphasized tone="high" style={styles.title} numberOfLines={2}>
          {feed.title}
        </AppText>
        <AppText role="caption1" tone="medium" style={styles.description} numberOfLines={2}>
          {feed.description ?? ' '}
        </AppText>
      </Pressable>
      <View style={styles.follow}>
        <FollowButton feed={feed} source={source} compact />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: TILE_WIDTH, borderRadius: radii.card, padding: space.m, marginRight: space.m },
  title: { marginTop: space.s, minHeight: 40 },
  description: { marginTop: space.xs, minHeight: 32 },
  follow: { marginTop: space.s, alignItems: 'flex-start' },
});
