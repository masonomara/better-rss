import type { ItemCard } from '@better-rss/core/api.ts';
import { useNavigation, useScrollToTop } from '@react-navigation/native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ItemRow } from '../components/ItemRow.tsx';
import { Icon } from '../components/Icon.tsx';
import { TopBar } from '../components/TopBar.tsx';
import { useTimeline } from '../data/timeline.ts';
import { supabase } from '../lib/supabase.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function FeedScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const timeline = useTimeline();
  const [refreshing, setRefreshing] = useState(false);
  const listRef = useRef<FlashListRef<ItemCard>>(null);
  useScrollToTop(listRef);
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
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <TopBar
        title="Feed"
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Text appearance"
            hitSlop={8}
            onPress={() => navigation.navigate('Appearance')}
            style={styles.aa}
          >
            <Icon name="aa" filled={false} color={theme.textHigh} />
          </Pressable>
        }
      />
      <FlashList
        ref={listRef}
        data={items}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <ItemRow card={item} />}
        onEndReached={() => {
          if (timeline.hasNextPage && !timeline.isFetchingNextPage) timeline.fetchNextPage();
        }}
        refreshing={refreshing}
        onRefresh={refresh}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: theme.textMedium }]}>
            Nothing new yet. Pull to refresh, or follow another site in Explore.
          </Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  aa: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: space.xl, fontSize: 15, textAlign: 'center' },
});
