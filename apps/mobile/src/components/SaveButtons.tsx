import type { ItemCard } from '@better-rss/core/api.ts';
import { Pressable, StyleSheet, View } from 'react-native';
import { useIsSaved, useSaveToggle } from '../data/library.ts';
import { accent, pressedOpacity, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Icon } from './Icon.tsx';

export function SaveButtons({ card }: { card: ItemCard }) {
  const theme = useTheme();
  const bookmarked = useIsSaved('bookmarks', card.id);
  const favorited = useIsSaved('favorites', card.id);
  const toggleBookmark = useSaveToggle('bookmarks', card);
  const toggleFavorite = useSaveToggle('favorites', card);

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={bookmarked ? 'Remove bookmark' : 'Bookmark'}
        hitSlop={8}
        onPress={() => toggleBookmark(!bookmarked)}
        style={({ pressed }) => [styles.button, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Icon name="bookmark" filled={bookmarked} color={bookmarked ? accent : theme.textLow} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={favorited ? 'Remove favorite' : 'Favorite'}
        hitSlop={8}
        onPress={() => toggleFavorite(!favorited)}
        style={({ pressed }) => [styles.button, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Icon name="favorite" filled={favorited} color={favorited ? accent : theme.textLow} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'flex-start' },
  button: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
});
