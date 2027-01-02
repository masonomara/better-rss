import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { CheckRow } from '../components/ListRow.tsx';
import { useItemCard } from '../data/item-card.ts';
import { useBookmarkAction, useBookmarkPlace, useCollections, useIsSaved, useLikeToggle } from '../data/library.ts';
import type { ItemCard } from '../lib/api.ts';
import { newId } from '../lib/random.ts';
import type { RootStackParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function SaveToScreen({ navigation, route }: NativeStackScreenProps<RootStackParams, 'SaveTo'>) {
  const theme = useTheme();
  const { itemId } = route.params;
  const card = useItemCard(itemId).data;
  const place = useBookmarkPlace(itemId);
  const liked = useIsSaved('likes', itemId);
  const collections = useCollections().data ?? [];

  if (!card) return <View style={[styles.sheet, { backgroundColor: theme.background }]} />;
  return (
    <SaveToRows card={card} place={place} liked={liked} collections={collections} close={() => navigation.goBack()} />
  );
}

function SaveToRows({
  card,
  place,
  liked,
  collections,
  close,
}: {
  card: ItemCard;
  place: string | null | undefined;
  liked: boolean;
  collections: { id: string; name: string }[];
  close: () => void;
}) {
  const theme = useTheme();
  const toggleLike = useLikeToggle(card);
  const bookmark = useBookmarkAction(card);

  const choose = (target: string | null, collection: { id: string; name: string; isNew: boolean } | null) => {
    if (place === target) bookmark.remove();
    else bookmark.save(collection);
    close();
  };

  const createCollection = () =>
    Alert.prompt('New collection', undefined, (text) => {
      const name = text.trim();
      if (!name) return;
      const existing = collections.find((collection) => collection.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        choose(existing.id, { id: existing.id, name: existing.name, isNew: false });
      } else {
        bookmark.save({ id: newId(), name, isNew: true });
        close();
      }
    });

  return (
    <ScrollView style={[styles.sheet, { backgroundColor: theme.background }]} contentContainerStyle={styles.content}>
      <CheckRow label="Liked" checked={liked} onPress={() => toggleLike(!liked)} />
      <CheckRow label="Bookmarks" checked={place === null} onPress={() => choose(null, null)} />
      {collections.map((collection) => (
        <CheckRow
          key={collection.id}
          label={collection.name}
          checked={place === collection.id}
          onPress={() => choose(collection.id, { id: collection.id, name: collection.name, isNew: false })}
        />
      ))}
      <CheckRow label="New collection…" onPress={createCollection} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sheet: { flexGrow: 0 },
  content: { paddingTop: space.xl, paddingBottom: space.l },
});
