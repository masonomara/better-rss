import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlashList } from '@shopify/flash-list';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../components/AppText.tsx';
import { CardRow } from '../components/CardRow.tsx';
import { useCollections, useSaved } from '../data/library.ts';
import { isOnlineOnly } from '../data/offline.ts';
import { usePullRefresh } from '../lib/use-pull-refresh.ts';
import type { RootStackParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function SavedScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'Saved'>) {
  const theme = useTheme();
  const { place } = route.params;
  const saved = useSaved(place.kind === 'liked' ? 'likes' : 'bookmarks');
  const collections = useCollections().data ?? [];
  const pull = usePullRefresh(() => saved.refetch());
  const title =
    place.kind === 'liked'
      ? 'Liked'
      : place.kind === 'bookmarks'
        ? 'Bookmarks'
        : (collections.find((collection) => collection.id === place.id)?.name ?? '');
  // Bookmarks holds the saves outside any collection.
  const collectionId = place.kind === 'collection' ? place.id : null;
  const rows = (saved.data ?? []).filter((row) => place.kind === 'liked' || row.collection_id === collectionId);

  useEffect(() => {
    navigation.setOptions({ title });
  }, [navigation, title]);

  const empty =
    place.kind === 'liked'
      ? 'Tap ♥ on an article to keep it here.'
      : 'Tap the bookmark on an article to save it for later.';

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlashList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <View>
            <CardRow card={item} />
            {place.kind !== 'liked' && isOnlineOnly(item.id) ? (
              <AppText role="caption1" tone="low" style={[styles.online, { borderColor: theme.border }]}>
                Online only
              </AppText>
            ) : null}
          </View>
        )}
        getItemType={(item) => item.feed_kind}
        refreshing={pull.refreshing}
        onRefresh={pull.onRefresh}
        ListEmptyComponent={
          saved.isPending ? null : (
            <AppText role="subheadline" tone="medium" style={styles.empty}>
              {empty}
            </AppText>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  online: { paddingHorizontal: space.l, paddingBottom: space.s, borderBottomWidth: StyleSheet.hairlineWidth },
  empty: { padding: space.xl, textAlign: 'center' },
});
