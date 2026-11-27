import type { ItemCard } from '@better-rss/core/api.ts';
import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, View } from 'react-native';
import { rememberCard } from '../data/saved-card.ts';
import { useBookmarkPlace, useIsSaved, useLikeToggle } from '../data/library.ts';
import { accent, pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { showCardActions } from './card-actions.ts';
import { Icon } from './Icon.tsx';

export function CardControls({ card }: { card: ItemCard }) {
  const theme = useTheme();
  const navigation = useNavigation();
  const bookmarked = useBookmarkPlace(card.id) !== undefined;
  const liked = useIsSaved('likes', card.id);
  const toggleLike = useLikeToggle(card);

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={bookmarked ? 'Change bookmark' : 'Bookmark'}
        hitSlop={8}
        onPress={() => {
          rememberCard(card);
          navigation.navigate('SaveTo', { itemId: card.id });
        }}
        style={({ pressed }) => [styles.button, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Icon name="bookmark" filled={bookmarked} color={bookmarked ? accent : theme.textLow} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={liked ? 'Remove like' : 'Like'}
        hitSlop={8}
        onPress={() => toggleLike(!liked)}
        style={({ pressed }) => [styles.button, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Icon name="like" filled={liked} color={liked ? accent : theme.textLow} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="More"
        hitSlop={8}
        onPress={() => showCardActions(card, navigation)}
        style={({ pressed }) => [styles.button, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Icon name="more" filled={false} color={theme.textLow} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginLeft: -space.s },
  button: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
});
