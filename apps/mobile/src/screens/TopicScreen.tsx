import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlashList } from '@shopify/flash-list';
import { useEffect } from 'react';
import { View } from 'react-native';
import { FeedListRow } from '../components/FeedListRow.tsx';
import { HelpRow } from '../components/HelpRow.tsx';
import { useTopicFeeds, useTopics } from '../data/explore.ts';
import type { RootStackParams } from '../navigation.tsx';
import { useTheme } from '../theme/useTheme.ts';

export function TopicScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'Topic'>) {
  const theme = useTheme();
  const { topicId } = route.params;
  const name = useTopics().data?.find((topic) => topic.id === topicId)?.name ?? '';
  const feeds = useTopicFeeds(topicId);
  useEffect(() => {
    navigation.setOptions({ title: name });
  }, [navigation, name]);
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <FlashList
        data={feeds.data ?? []}
        keyExtractor={(feed) => feed.id}
        renderItem={({ item }) => <FeedListRow feed={item} source="category" />}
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
