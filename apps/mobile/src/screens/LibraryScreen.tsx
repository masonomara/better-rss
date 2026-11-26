import { FlashList } from '@shopify/flash-list';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ItemRow } from '../components/ItemRow.tsx';
import { TopBar } from '../components/TopBar.tsx';
import { useSaved, type SavedList } from '../data/library.ts';
import { pressedOpacity, radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

const SEGMENTS: { id: SavedList; label: string }[] = [
  { id: 'bookmarks', label: 'Bookmarks' },
  { id: 'likes', label: 'Liked' },
];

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

export function LibraryScreen() {
  const theme = useTheme();
  const [segment, setSegment] = useState<SavedList>('bookmarks');

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <TopBar title="Library" />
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
      <SavedItems list={segment} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  segments: { flexDirection: 'row', margin: space.l, padding: 3, borderRadius: radii.card },
  segment: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radii.card - 3 },
  segmentLabel: { fontSize: 14, fontWeight: '600' },
});
