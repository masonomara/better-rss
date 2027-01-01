import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { useTags } from '../data/tags.ts';
import { radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';

export function TagChips({ selected, onSelect }: { selected: string | null; onSelect: (id: string | null) => void }) {
  const theme = useTheme();
  const tags = (useTags().data ?? []).filter((tag) => tag.feed_ids.length > 0);
  if (tags.length === 0) return null;
  const chips = [{ id: null, name: 'All' }, ...tags.map((tag) => ({ id: tag.id, name: tag.name }))];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.scroll}
    >
      {chips.map((chip) => {
        const active = chip.id === selected;
        return (
          <Pressable
            key={chip.id ?? 'all'}
            accessibilityRole="button"
            accessibilityLabel={chip.id === null ? 'All feeds' : `${chip.name} tag`}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(chip.id)}
            style={[styles.chip, { backgroundColor: active ? theme.textHigh : theme.surfaceOne }]}
          >
            <AppText role="subheadline" emphasized style={{ color: active ? theme.background : theme.textHigh }}>
              {chip.name}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  row: { paddingHorizontal: space.l, paddingVertical: space.s, gap: space.s },
  chip: { minHeight: 36, borderRadius: radii.card, paddingHorizontal: space.l, justifyContent: 'center' },
});
