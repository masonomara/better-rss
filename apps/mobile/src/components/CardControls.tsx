import type { ItemCard } from '@better-rss/core/api.ts';
import { MenuView } from '@react-native-menu/menu';
import { Pressable, StyleSheet, View } from 'react-native';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { useCardMenu, useSaveActions } from './CardMenu.tsx';
import { Icon } from './Icon.tsx';
import { SaveIcon } from './SaveIcon.tsx';

export function CardControls({ card }: { card: ItemCard }) {
  const theme = useTheme();
  const { menu, run } = useCardMenu(card);
  const save = useSaveActions(card);

  return (
    <View style={styles.row}>
      <SaveIcon name="bookmark" on={save.bookmarked} label={save.bookmarkLabel} onPress={save.bookmark} />
      <SaveIcon name="like" on={save.liked} label={save.likeLabel} onPress={save.like} />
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
