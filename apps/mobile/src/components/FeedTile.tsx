import type { FeedCard } from '@better-rss/core/api.ts';
import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { FollowSource } from '../lib/analytics.ts';
import { pressedOpacity, radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { FeedImage } from './FeedImage.tsx';
import { FollowButton } from './FollowButton.tsx';

export const TILE_WIDTH = 150;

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
        <Text style={[styles.title, { color: theme.textHigh }]} numberOfLines={2}>
          {feed.title}
        </Text>
        <Text style={[styles.description, { color: theme.textMedium }]} numberOfLines={2}>
          {feed.description ?? ' '}
        </Text>
      </Pressable>
      <View style={styles.follow}>
        <FollowButton feed={feed} source={source} compact />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: TILE_WIDTH, borderRadius: radii.card, padding: space.m, marginRight: space.m },
  title: { fontSize: 15, fontWeight: '600', marginTop: space.s, minHeight: 36 },
  description: { fontSize: 12, marginTop: space.xs, minHeight: 32 },
  follow: { marginTop: space.s, alignItems: 'flex-start' },
});
