import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlashList } from '@shopify/flash-list';
import { StyleSheet, Text, View } from 'react-native';
import { FeedHeader, FeedHeaderSkeleton } from '../components/FeedHeader.tsx';
import { ItemRow } from '../components/ItemRow.tsx';
import { useFeed, useFeedItems } from '../data/feed-page.ts';
import type { RootStackParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function FeedPageScreen({ route }: NativeStackScreenProps<RootStackParams, 'FeedPage'>) {
  const theme = useTheme();
  const { feedId } = route.params;
  const feed = useFeed(feedId);
  const items = useFeedItems(feedId);
  const rows = items.data?.pages.flat() ?? [];

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlashList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={feed.data ? <FeedHeader feed={feed.data} /> : <FeedHeaderSkeleton />}
        renderItem={({ item }) => <ItemRow card={item} onFeedPage />}
        onEndReached={() => {
          if (items.hasNextPage && !items.isFetchingNextPage) items.fetchNextPage();
        }}
        refreshing={items.isRefetching}
        onRefresh={() => Promise.all([feed.refetch(), items.refetch()])}
        ListEmptyComponent={items.isPending ? null : <Text style={[styles.empty, { color: theme.textMedium }]}>No articles yet.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  empty: { padding: space.xl, fontSize: 15, textAlign: 'center' },
});
