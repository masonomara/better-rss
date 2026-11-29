import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { FeedHeader, FeedHeaderSkeleton } from '../components/FeedHeader.tsx';
import { FollowButton } from '../components/FollowButton.tsx';
import { CardRow } from '../components/CardRow.tsx';
import { LeftOffRow } from '../components/LeftOffRow.tsx';
import { useFeed, useFeedItems } from '../data/feed-page.ts';
import { newCountBucket, useLeftOff } from '../data/position.ts';
import { buildRows, markerRowIndex, type Row } from '../data/rows.ts';
import { track } from '../lib/analytics.ts';
import { RESTORE_POSITION } from '../lib/config.ts';
import type { RootStackParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function FeedPageScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'FeedPage'>) {
  const theme = useTheme();
  const { feedId } = route.params;
  const feed = useFeed(feedId);
  const items = useFeedItems(feedId);
  const listRef = useRef<FlashListRef<Row>>(null);
  const restored = useRef(false);
  const cards = useMemo(() => items.data?.pages.flat() ?? [], [items.data]);
  const leftOff = useLeftOff(`page:${feedId}`, cards);
  const rows = useMemo(() => buildRows(cards, leftOff.marker, leftOff.readAt), [cards, leftOff.marker, leftOff.readAt]);
  const [heroHeight, setHeroHeight] = useState<number | null>(null);
  const [pastHero, setPastHero] = useState(false);
  const feedData = feed.data;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: pastHero && feedData ? feedData.title : '',
      headerRight: pastHero && feedData ? () => <FollowButton feed={feedData} source="feed_page" compact /> : undefined,
    });
  }, [navigation, pastHero, feedData]);

  useEffect(() => {
    if (restored.current || !leftOff.ready || items.isPending) return;
    restored.current = true;
    track('position_restore', { new_count: newCountBucket(leftOff.marker ?? 0) });
    const index = markerRowIndex(rows);
    if (RESTORE_POSITION && index > 0) listRef.current?.scrollToIndex({ index, viewPosition: 0, animated: false });
  }, [leftOff.ready, leftOff.marker, items.isPending, rows]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (heroHeight !== null) setPastHero(event.nativeEvent.contentOffset.y > heroHeight);
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlashList
        ref={listRef}
        data={rows}
        keyExtractor={(row) => (row.type === 'item' ? String(row.card.id) : 'marker')}
        getItemType={(row) => (row.type === 'item' ? row.card.feed_kind : row.type)}
        ListHeaderComponent={
          <View onLayout={(event: LayoutChangeEvent) => setHeroHeight(event.nativeEvent.layout.height)}>
            {feed.data ? <FeedHeader feed={feed.data} /> : <FeedHeaderSkeleton />}
          </View>
        }
        onScroll={onScroll}
        scrollEventThrottle={32}
        renderItem={({ item: row }) => {
          if (row.type === 'marker') return <LeftOffRow readAt={row.readAt} />;
          if (row.type === 'suggestion') return null;
          return <CardRow card={row.card} onFeedPage />;
        }}
        onViewableItemsChanged={leftOff.onViewableItemsChanged}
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
