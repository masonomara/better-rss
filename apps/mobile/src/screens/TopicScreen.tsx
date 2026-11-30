import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect } from 'react';
import { FeedRowList } from '../components/FeedListRow.tsx';
import { useTopicFeeds, useTopics } from '../data/explore.ts';
import type { RootStackParams } from '../navigation.tsx';

export function TopicScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'Topic'>) {
  const { topicId } = route.params;
  const name = useTopics().data?.find((topic) => topic.id === topicId)?.name ?? '';
  const feeds = useTopicFeeds(topicId);
  useEffect(() => {
    navigation.setOptions({ title: name });
  }, [navigation, name]);
  return <FeedRowList feeds={feeds} source="category" />;
}
