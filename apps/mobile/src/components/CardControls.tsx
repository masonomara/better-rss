import type { ItemCard } from '@better-rss/core/api.ts';
import { MenuView } from '@react-native-menu/menu';
import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, View } from 'react-native';
import { rememberCard } from '../data/saved-card.ts';
import { useBookmarkPlace, useIsSaved, useLikeToggle } from '../data/library.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { useCardMenu } from './CardMenu.tsx';
import { Icon } from './Icon.tsx';
import { SaveIcon } from './SaveIcon.tsx';

export function CardControls({ card }: { card: ItemCard }) {
  const theme = useTheme();
  const navigation = useNavigation();
  const { menu, run } = useCardMenu(card);
  const bookmarked = useBookmarkPlace(card.id) !== undefined;
  const liked = useIsSaved('likes', card.id);
  const toggleLike = useLikeToggle(card);

  return (
    <View style={styles.row}>
      <SaveIcon
        name="bookmark"
        on={bookmarked}
        label={bookmarked ? 'Change bookmark' : 'Bookmark'}
        onPress={() => {
          rememberCard(card);
          navigation.navigate('SaveTo', { itemId: card.id });
        }}
      />
      <SaveIcon name="like" on={liked} label={liked ? 'Remove like' : 'Like'} onPress={() => toggleLike(!liked)} />
      <MenuView actions={menu} onPressAction={({ nativeEvent }) => run(nativeEvent.event)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More"
          hitSlop={8}
          style={({ pressed }) => [styles.button, pressed ? { opacity: pressedOpacity } : null]}
        >
          <Icon name="more" filled={false} color={theme.textLow} />
        </Pressable>
      </MenuView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginLeft: -space.s },
  button: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
});
