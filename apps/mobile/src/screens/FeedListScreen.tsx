import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect } from 'react';
import { FeedRowList } from '../components/FeedListRow.tsx';
import { useFeedList } from '../data/explore.ts';
import type { RootStackParams } from '../navigation.tsx';

export function FeedListScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'FeedList'>) {
  const { list } = route.params;
  const feeds = useFeedList(list);
  useEffect(() => {
    navigation.setOptions({ title: list === 'popular' ? 'Popular' : 'Random' });
  }, [navigation, list]);
  return <FeedRowList feeds={feeds} source={list === 'popular' ? 'explore_popular' : 'random'} />;
}
