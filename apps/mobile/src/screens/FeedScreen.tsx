import { useNavigation, useScrollToTop } from '@react-navigation/native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../components/AppText.tsx';
import { BuildingFeed } from '../components/BuildingFeed.tsx';
import { CardRow } from '../components/CardRow.tsx';
import { Icon } from '../components/Icon.tsx';
import { LeftOffRow } from '../components/LeftOffRow.tsx';
import { SuggestionRow } from '../components/SuggestionRow.tsx';
import { TagChips } from '../components/TagChips.tsx';
import { TopBar } from '../components/TopBar.tsx';
import { useInlineSuggestions } from '../data/explore.ts';
import { useFollows } from '../data/follows.ts';
import { type TimelineKey, useLeftOff, useRestorePosition } from '../data/reading-position.ts';
import { buildRows, type Row } from '../data/rows.ts';
import { useTags } from '../data/tags.ts';
import { useTimeline } from '../data/timeline.ts';
import { track } from '../lib/analytics.ts';
import { usePrefs } from '../lib/prefs.ts';
import { supabase } from '../lib/supabase.ts';
import { usePullRefresh } from '../lib/use-pull-refresh.ts';
import { space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

function Timeline({ tagId }: { tagId: string | null }) {
  const timeline = useTimeline(tagId);
  const follows = useFollows();
  const pull = usePullRefresh(() => Promise.all([supabase.rpc('request_refresh'), timeline.refetch()]));
  const listRef = useRef<FlashListRef<Row>>(null);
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

  useRestorePosition(listRef, leftOff.ready && !timeline.isPending, leftOff.marker, rows);

  if (timeline.isPending) return <BuildingFeed />;

  return (
    <FlashList
      ref={listRef}
      data={rows}
      keyExtractor={(row) =>
        row.type === 'item' ? String(row.card.id) : row.type === 'marker' ? 'marker' : `suggestion:${row.feed.id}`
      }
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
      refreshing={pull.refreshing}
      onRefresh={pull.onRefresh}
      ListEmptyComponent={
        <AppText role="subheadline" tone="medium" style={styles.empty}>
          {tagId ? 'Nothing in this tag yet.' : 'Nothing new yet. Pull to refresh, or follow another site in Explore.'}
        </AppText>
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
  aa: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: space.xl, textAlign: 'center' },
});
