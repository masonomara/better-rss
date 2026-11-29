import type { ItemCard } from '@better-rss/core/api.ts';
import { MenuView, type MenuAction } from '@react-native-menu/menu';
import { useNavigation } from '@react-navigation/native';
import { useMemo, type ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { useBookmarkPlace, useIsSaved, useLikeToggle } from '../data/library.ts';
import { rememberCard } from '../data/saved-card.ts';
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

export function CardMenu({
  card,
  onPress,
  hint,
  label,
  style,
  children,
}: {
  card: ItemCard;
  onPress: () => void;
  hint?: string;
  label?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const theme = useTheme();
  const navigation = useNavigation();
  const { actions, menu, run } = useCardMenu(card);
  const bookmarked = useBookmarkPlace(card.id) !== undefined;
  const liked = useIsSaved('likes', card.id);
  const toggleLike = useLikeToggle(card);
  const accessibilityActions = [
    { name: 'bookmark', label: bookmarked ? 'Change bookmark' : 'Bookmark' },
    { name: 'like', label: liked ? 'Remove like' : 'Like' },
    ...actions.map((action) => ({ name: action.id, label: action.label })),
  ];

  const onAccessibilityAction = (name: string) => {
    if (name === 'bookmark') {
      rememberCard(card);
      navigation.navigate('SaveTo', { itemId: card.id });
    } else if (name === 'like') {
      toggleLike(!liked);
    } else {
      run(name);
    }
  };

  return (
    <MenuView style={fullWidth} shouldOpenOnLongPress actions={menu} onPressAction={({ nativeEvent }) => run(nativeEvent.event)}>
      <Pressable
        onPress={onPress}
        accessibilityLabel={label}
        accessibilityHint={hint}
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={({ nativeEvent }) => onAccessibilityAction(nativeEvent.actionName)}
        style={({ pressed }) => [style, pressed ? { backgroundColor: theme.surfaceOne } : null]}
      >
        {children}
      </Pressable>
    </MenuView>
  );
}
