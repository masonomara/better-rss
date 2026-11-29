import { relativeAge } from '@better-rss/core/relative-age.ts';
import type { ItemCard } from '@better-rss/core/api.ts';
import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { pressedOpacity, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { FeedImage } from './FeedImage.tsx';

export function MetaLine({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  const theme = useTheme();
  const navigation = useNavigation();
  const age = relativeAge(new Date(card.sort_at), new Date());

  if (onFeedPage) {
    return (
      <Text style={[styles.meta, styles.grow, { color: theme.textMedium }]} numberOfLines={1}>
        {age}
      </Text>
    );
  }

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint="Opens the feed"
      hitSlop={{ top: 12, bottom: 12 }}
      onPress={() => navigation.navigate('FeedPage', { feedId: card.feed_id })}
      style={({ pressed }) => [styles.publication, pressed ? { opacity: pressedOpacity } : null]}
    >
      <FeedImage feed={{ title: card.feed_title, image_url: card.feed_image_url }} size={34} />
      <View style={styles.info}>
        <Text style={[styles.meta, { color: theme.textMedium }]} numberOfLines={1}>
          {card.feed_title} ›
        </Text>
        <Text style={[styles.age, { color: theme.textLow }]}>{age}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  publication: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.s },
  info: { flexDirection: 'column', flexShrink: 1 },
  meta: { fontSize: 12, lineHeight: 15, flexShrink: 1, fontWeight: '600' },
  age: { fontSize: 12, lineHeight: 15, flexShrink: 1 },
});
