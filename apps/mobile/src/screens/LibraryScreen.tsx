import type { FollowedFeed } from '@better-rss/core/api.ts';
import { displaySection } from '@better-rss/core/title.ts';
import { FlashList } from '@shopify/flash-list';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ItemRow } from '../components/ItemRow.tsx';
import { useFollowToggle, useFollows } from '../data/follows.ts';
import { useSaved, type SavedList } from '../data/library.ts';
import { pressedOpacity, radii, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

type Segment = 'Feeds' | SavedList;
const SEGMENTS: { id: Segment; label: string }[] = [
  { id: 'Feeds', label: 'Feeds' },
  { id: 'bookmarks', label: 'Bookmarks' },
  { id: 'favorites', label: 'Favorites' },
];

function FeedRow({ feed }: { feed: FollowedFeed }) {
  const theme = useTheme();
  const section = displaySection(feed.section);
  const toggle = useFollowToggle({
    id: feed.id,
    title: feed.title,
    section: feed.section,
    description: null,
    image_url: feed.image_url,
    kind: feed.kind,
  });
  return (
    <View style={[styles.feedRow, { borderColor: theme.border }]}>
      <View style={styles.feedText}>
        <Text style={[styles.feedTitle, { color: theme.textHigh }]} numberOfLines={1}>
          {feed.title}
        </Text>
        {section ? (
          <Text style={[styles.feedSection, { color: theme.textMedium }]} numberOfLines={1}>
            {section}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => toggle(false)}
        style={({ pressed }) => [styles.unfollow, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Text style={[styles.unfollowLabel, { color: theme.textMedium }]}>Unfollow</Text>
      </Pressable>
    </View>
  );
}

function SavedItems({ list }: { list: SavedList }) {
  const saved = useSaved(list);
  return (
    <FlashList
      data={saved.data ?? []}
      keyExtractor={(item) => String(item.id)}
      renderItem={({ item }) => <ItemRow card={item} />}
      refreshing={saved.isRefetching}
      onRefresh={() => saved.refetch()}
    />
  );
}

function Feeds() {
  const follows = useFollows();
  return (
    <FlashList
      data={follows.data ?? []}
      keyExtractor={(feed) => feed.id}
      renderItem={({ item }) => <FeedRow feed={item} />}
      refreshing={follows.isRefetching}
      onRefresh={() => follows.refetch()}
    />
  );
}

export function LibraryScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [segment, setSegment] = useState<Segment>('Feeds');

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={[styles.segments, { backgroundColor: theme.surfaceOne }]}>
        {SEGMENTS.map(({ id, label }) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityState={{ selected: segment === id }}
            onPress={() => setSegment(id)}
            style={({ pressed }) => [
              styles.segment,
              segment === id ? { backgroundColor: theme.background } : null,
              pressed ? { opacity: pressedOpacity } : null,
            ]}
          >
            <Text style={[styles.segmentLabel, { color: segment === id ? theme.textHigh : theme.textMedium }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {segment === 'Feeds' ? <Feeds /> : <SavedItems list={segment} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  segments: { flexDirection: 'row', margin: space.l, padding: 3, borderRadius: radii.card },
  segment: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radii.card - 3 },
  segmentLabel: { fontSize: 14, fontWeight: '600' },
  feedRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.l, minHeight: tapTarget + space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  feedText: { flex: 1 },
  feedTitle: { fontSize: 17, fontWeight: '600' },
  feedSection: { fontSize: 13, marginTop: space.xs },
  unfollow: { minHeight: tapTarget, justifyContent: 'center', paddingLeft: space.l },
  unfollowLabel: { fontSize: 15 },
});
