import { relativeAge } from '../lib/relative-age.ts';
import type { ItemCard } from '../lib/api.ts';
import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, View } from 'react-native';
import { pressedOpacity, space } from '../theme/tokens.ts';
import { AppText } from './AppText.tsx';
import { FeedImage } from './FeedImage.tsx';

export function MetaLine({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  const navigation = useNavigation();
  const age = relativeAge(new Date(card.sort_at), new Date());

  if (onFeedPage) {
    return (
      <AppText role="caption1" emphasized tabular tone="medium" style={[styles.shrink, styles.grow]} numberOfLines={1}>
        {age}
      </AppText>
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
        <AppText role="caption1" emphasized tone="medium" style={styles.shrink} numberOfLines={1}>
          {card.feed_title} ›
        </AppText>
        <AppText role="caption1" tabular tone="low" style={styles.shrink}>
          {age}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  shrink: { flexShrink: 1 },
  publication: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.s },
  info: { flexDirection: 'column', flexShrink: 1 },
});
