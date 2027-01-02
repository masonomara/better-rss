import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect } from 'react';
import { FeedList } from '../components/FeedList.tsx';
import { useExploreList } from '../data/explore.ts';
import type { RootStackParams } from '../navigation.tsx';

export function ExploreListScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'ExploreList'>) {
  const { list } = route.params;
  const feeds = useExploreList(list);
  useEffect(() => {
    navigation.setOptions({ title: list === 'popular' ? 'Popular' : 'Random' });
  }, [navigation, list]);
  return <FeedList feeds={feeds} source={list === 'popular' ? 'explore_popular' : 'random'} />;
}
