import type { ItemCard } from '@better-rss/core/api.ts';
import { MenuView, type MenuAction } from '@react-native-menu/menu';
import { useNavigation } from '@react-navigation/native';
import { useMemo, type ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { cardActions } from './card-actions.ts';
import { useTheme } from '../theme/useTheme.ts';

export function useCardMenu(card: ItemCard) {
  const navigation = useNavigation();
  return useMemo(() => {
    const actions = cardActions(card, navigation);
    const menu: MenuAction[] = actions.map((action) => ({ id: action.id, title: action.label, image: action.symbol }));
    const run = (id: string) => actions.find((action) => action.id === id)?.run();
    return { menu, run };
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
  const { menu, run } = useCardMenu(card);
  return (
    <MenuView shouldOpenOnLongPress actions={menu} onPressAction={({ nativeEvent }) => run(nativeEvent.event)}>
      <Pressable
        onPress={onPress}
        accessibilityLabel={label}
        accessibilityHint={hint}
        style={({ pressed }) => [style, pressed ? { backgroundColor: theme.surfaceOne } : null]}
      >
        {children}
      </Pressable>
    </MenuView>
  );
}
