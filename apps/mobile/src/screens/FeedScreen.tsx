import { FlashList } from '@shopify/flash-list';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ItemRow } from '../components/ItemRow.tsx';
import { useTimeline } from '../data/timeline.ts';
import { supabase } from '../lib/supabase.ts';
import { useTheme } from '../theme/useTheme.ts';

export function FeedScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const timeline = useTimeline();
  const [refreshing, setRefreshing] = useState(false);
  const items = timeline.data?.pages.flat() ?? [];

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([supabase.rpc('request_refresh'), timeline.refetch()]);
    setRefreshing(false);
  };

  if (timeline.isPending) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <FlashList
        data={items}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <ItemRow card={item} />}
        onEndReached={() => {
          if (timeline.hasNextPage && !timeline.isFetchingNextPage) timeline.fetchNextPage();
        }}
        refreshing={refreshing}
        onRefresh={refresh}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
