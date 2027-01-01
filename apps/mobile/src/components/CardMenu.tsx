import { type MenuAction, MenuView } from '@react-native-menu/menu';
import { useNavigation } from '@react-navigation/native';
import { type ReactNode, useMemo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useBookmarkPlace, useIsSaved, useLikeToggle } from '../data/library.ts';
import { rememberCard } from '../data/saved-card.ts';
import type { ItemCard } from '../lib/api.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { cardActions } from './card-actions.ts';

const fullWidth = { alignSelf: 'stretch' } as const;

export function useCardMenu(card: ItemCard) {
  const navigation = useNavigation();
  return useMemo(() => {
    const actions = cardActions(card, navigation);
    const menu: MenuAction[] = actions.map((action) => ({ id: action.id, title: action.label, image: action.symbol }));
    const run = (id: string) => actions.find((action) => action.id === id)?.run();
    return { actions, menu, run };
  }, [card, navigation]);
}

export function useSaveActions(card: ItemCard) {
  const navigation = useNavigation();
  const bookmarked = useBookmarkPlace(card.id) !== undefined;
  const liked = useIsSaved('likes', card.id);
  const toggleLike = useLikeToggle(card);
  return {
    bookmarked,
    liked,
    bookmarkLabel: bookmarked ? 'Change bookmark' : 'Bookmark',
    likeLabel: liked ? 'Remove like' : 'Like',
    bookmark() {
      rememberCard(card);
      navigation.navigate('SaveTo', { itemId: card.id });
    },
    like: () => toggleLike(!liked),
  };
}

/** A timeline card's row: opens on tap, shows the card menu on long press, and offers both to VoiceOver. */
export function CardMenu({
  card,
  onPress,
  hint,
  label,
  extraActions = [],
  children,
}: {
  card: ItemCard;
  onPress: () => void;
  hint?: string;
  label?: string;
  /** VoiceOver actions for controls nested in the row, which VoiceOver can't reach on their own. */
  extraActions?: { name: string; label: string; run: () => void }[];
  children: ReactNode;
}) {
  const theme = useTheme();
  const { actions, menu, run } = useCardMenu(card);
  const save = useSaveActions(card);
  const accessibilityActions = [
    ...extraActions.map(({ name, label: actionLabel }) => ({ name, label: actionLabel })),
    { name: 'bookmark', label: save.bookmarkLabel },
    { name: 'like', label: save.likeLabel },
    ...actions.map((action) => ({ name: action.id, label: action.label })),
  ];

  const onAccessibilityAction = (name: string) => {
    const extra = extraActions.find((action) => action.name === name);
    if (extra) extra.run();
    else if (name === 'bookmark') save.bookmark();
    else if (name === 'like') save.like();
    else run(name);
  };

  return (
    <MenuView
      style={fullWidth}
      shouldOpenOnLongPress
      actions={menu}
      onPressAction={({ nativeEvent }) => run(nativeEvent.event)}
    >
      <Pressable
        onPress={onPress}
        accessibilityLabel={label}
        accessibilityHint={hint}
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={({ nativeEvent }) => onAccessibilityAction(nativeEvent.actionName)}
        style={({ pressed }) => [
          styles.row,
          { borderColor: theme.border },
          pressed ? { backgroundColor: theme.surfaceOne } : null,
        ]}
      >
        {children}
      </Pressable>
    </MenuView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.l, paddingTop: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
});
