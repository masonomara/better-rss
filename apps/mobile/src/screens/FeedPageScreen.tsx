import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlashList } from '@shopify/flash-list';
import { useLayoutEffect, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { FollowButton } from '../components/FollowButton.tsx';
import { FeedHeader, FeedHeaderSkeleton } from '../components/FeedHeader.tsx';
import { ItemRow } from '../components/ItemRow.tsx';
import { useFeed, useFeedItems } from '../data/feed-page.ts';
import type { RootStackParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function FeedPageScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'FeedPage'>) {
  const theme = useTheme();
  const { feedId } = route.params;
  const feed = useFeed(feedId);
  const items = useFeedItems(feedId);
  const rows = items.data?.pages.flat() ?? [];
  const [heroHeight, setHeroHeight] = useState<number | null>(null);
  const [pastHero, setPastHero] = useState(false);
  const feedData = feed.data;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: pastHero && feedData ? feedData.title : '',
      headerRight: pastHero && feedData ? () => <FollowButton feed={feedData} source="feed_page" compact /> : undefined,
    });
  }, [navigation, pastHero, feedData]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (heroHeight !== null) setPastHero(event.nativeEvent.contentOffset.y > heroHeight);
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlashList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={
          <View onLayout={(event: LayoutChangeEvent) => setHeroHeight(event.nativeEvent.layout.height)}>
            {feed.data ? <FeedHeader feed={feed.data} /> : <FeedHeaderSkeleton />}
          </View>
        }
        onScroll={onScroll}
        scrollEventThrottle={32}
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
