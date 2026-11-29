import { useNavigation, useScrollToTop } from '@react-navigation/native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BuildingFeed } from '../components/BuildingFeed.tsx';
import { Icon } from '../components/Icon.tsx';
import { CardRow } from '../components/CardRow.tsx';
import { LeftOffRow } from '../components/LeftOffRow.tsx';
import { SuggestionRow } from '../components/SuggestionRow.tsx';
import { TagChips } from '../components/TagChips.tsx';
import { TopBar } from '../components/TopBar.tsx';
import { useInlineSuggestions } from '../data/explore.ts';
import { useFollows } from '../data/follows.ts';
import { newCountBucket, useLeftOff, type TimelineKey } from '../data/position.ts';
import { buildRows, markerRowIndex, type Row } from '../data/rows.ts';
import { useTags } from '../data/tags.ts';
import { useTimeline } from '../data/timeline.ts';
import { track } from '../lib/analytics.ts';
import { RESTORE_POSITION } from '../lib/config.ts';
import { usePrefs } from '../lib/prefs.ts';
import { supabase } from '../lib/supabase.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

function Timeline({ tagId }: { tagId: string | null }) {
  const theme = useTheme();
  const timeline = useTimeline(tagId);
  const follows = useFollows();
  const [refreshing, setRefreshing] = useState(false);
  const listRef = useRef<FlashListRef<Row>>(null);
  const restored = useRef(false);
  useScrollToTop(listRef);

  const key: TimelineKey = tagId ? `tag:${tagId}` : 'feed';
  const items = useMemo(() => timeline.data?.pages.flat() ?? [], [timeline.data]);
  const leftOff = useLeftOff(key, items);
  const wantsSuggestions = tagId === null && follows.isSuccess && follows.data.length < 3;
  const suggestions = useInlineSuggestions(wantsSuggestions);
  const rows = useMemo(
    () => buildRows(items, leftOff.marker, leftOff.readAt, wantsSuggestions ? suggestions.data : undefined),
    [items, leftOff.marker, leftOff.readAt, suggestions.data, wantsSuggestions],
  );

  useEffect(() => {
    if (restored.current || !leftOff.ready || timeline.isPending) return;
    restored.current = true;
    track('position_restore', { new_count: newCountBucket(leftOff.marker ?? 0) });
    const index = markerRowIndex(rows);
    if (RESTORE_POSITION && index > 0) listRef.current?.scrollToIndex({ index, viewPosition: 0, animated: false });
  }, [leftOff.ready, leftOff.marker, timeline.isPending, rows]);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([supabase.rpc('request_refresh'), timeline.refetch()]);
    setRefreshing(false);
  };

  if (timeline.isPending) return <BuildingFeed />;

  return (
    <FlashList
      ref={listRef}
      data={rows}
      keyExtractor={(row) => (row.type === 'item' ? String(row.card.id) : row.type === 'marker' ? 'marker' : `suggestion:${row.feed.id}`)}
      getItemType={(row) => (row.type === 'item' ? row.card.feed_kind : row.type)}
      renderItem={({ item: row }) => {
        if (row.type === 'marker') return <LeftOffRow readAt={row.readAt} />;
        if (row.type === 'suggestion') return <SuggestionRow feed={row.feed} slot={row.slot} />;
        return <CardRow card={row.card} />;
      }}
      onViewableItemsChanged={leftOff.onViewableItemsChanged}
      onEndReached={() => {
        if (timeline.hasNextPage && !timeline.isFetchingNextPage) timeline.fetchNextPage();
      }}
      refreshing={refreshing}
      onRefresh={refresh}
      ListEmptyComponent={
        <Text style={[styles.empty, { color: theme.textMedium }]}>
          {tagId ? 'Nothing in this tag yet.' : 'Nothing new yet. Pull to refresh, or follow another site in Explore.'}
        </Text>
      }
    />
  );
}

export function FeedScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const prefs = usePrefs();
  const tags = useTags().data ?? [];
  const [tagId, setTagId] = useState<string | null>(null);
  const activeTag = tagId !== null && tags.some((tag) => tag.id === tagId && tag.feed_ids.length > 0) ? tagId : null;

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
      {prefs.tag_chips ? (
        <TagChips
          selected={activeTag}
          onSelect={(id) => {
            if (id) track('tag_chip', {});
            setTagId(id);
          }}
        />
      ) : null}
      <Timeline key={activeTag ?? 'all'} tagId={activeTag} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  aa: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: space.xl, fontSize: 15, textAlign: 'center' },
});
