import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  View,
} from 'react-native';
import { AppText } from '../components/AppText.tsx';
import { CardRow } from '../components/CardRow.tsx';
import { FeedHeader, FeedHeaderSkeleton } from '../components/FeedHeader.tsx';
import { FollowButton } from '../components/FollowButton.tsx';
import { LeftOffRow } from '../components/LeftOffRow.tsx';
import { useFeed, useFeedItems } from '../data/feed-page.ts';
import { useLeftOff, useRestorePosition } from '../data/reading-position.ts';
import { buildRows, type Row } from '../data/rows.ts';
import { usePullRefresh } from '../lib/use-pull-refresh.ts';
import type { RootStackParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function FeedPageScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'FeedPage'>) {
  const theme = useTheme();
  const { feedId } = route.params;
  const feed = useFeed(feedId);
  const items = useFeedItems(feedId);
  const listRef = useRef<FlashListRef<Row>>(null);
  const cards = useMemo(() => items.data?.pages.flat() ?? [], [items.data]);
  const leftOff = useLeftOff(`page:${feedId}`, cards);
  const rows = useMemo(() => buildRows(cards, leftOff.marker, leftOff.readAt), [cards, leftOff.marker, leftOff.readAt]);
  const [heroHeight, setHeroHeight] = useState<number | null>(null);
  const [pastHero, setPastHero] = useState(false);
  const feedData = feed.data;
  const pull = usePullRefresh(() => Promise.all([feed.refetch(), items.refetch()]));

  useLayoutEffect(() => {
    navigation.setOptions({
      title: pastHero && feedData ? feedData.title : '',
      headerRight: pastHero && feedData ? () => <FollowButton feed={feedData} source="feed_page" compact /> : undefined,
    });
  }, [navigation, pastHero, feedData]);

  useRestorePosition(listRef, leftOff.ready && !items.isPending, leftOff.marker, rows);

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
        refreshing={pull.refreshing}
        onRefresh={pull.onRefresh}
        ListEmptyComponent={
          items.isPending ? null : (
            <AppText role="subheadline" tone="medium" style={styles.empty}>
              {feed.data?.kind === 'podcast' ? 'No episodes yet.' : 'No articles yet.'}
            </AppText>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  empty: { padding: space.xl, textAlign: 'center' },
});
