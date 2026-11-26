import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlashList } from '@shopify/flash-list';
import { useEffect } from 'react';
import { View } from 'react-native';
import { FeedListRow } from '../components/FeedListRow.tsx';
import { HelpRow } from '../components/HelpRow.tsx';
import { useFeedList } from '../data/explore.ts';
import type { RootStackParams } from '../navigation.tsx';
import { useTheme } from '../theme/useTheme.ts';

export function FeedListScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'FeedList'>) {
  const theme = useTheme();
  const { list } = route.params;
  const feeds = useFeedList(list);
  useEffect(() => {
    navigation.setOptions({ title: list === 'popular' ? 'Popular' : 'Random' });
  }, [navigation, list]);
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <FlashList
        data={feeds.data ?? []}
        keyExtractor={(feed) => feed.id}
        renderItem={({ item }) => <FeedListRow feed={item} source={list === 'popular' ? 'explore_popular' : 'random'} />}
        onEndReached={() => {
          if (feeds.hasNextPage && !feeds.isFetchingNextPage) feeds.fetchNextPage();
        }}
        refreshing={feeds.isRefetching}
        onRefresh={() => feeds.refetch()}
        ListFooterComponent={<HelpRow />}
      />
    </View>
  );
}
