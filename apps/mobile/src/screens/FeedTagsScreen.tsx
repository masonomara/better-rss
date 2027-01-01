import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { CheckRow } from '../components/ListRow.tsx';
import { useFeedTagToggle, useTags } from '../data/tags.ts';
import { newId } from '../lib/random.ts';
import type { RootStackParams } from '../navigation.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function FeedTagsScreen({ route }: NativeStackScreenProps<RootStackParams, 'FeedTags'>) {
  const theme = useTheme();
  const { feedId } = route.params;
  const tags = useTags().data ?? [];
  const toggle = useFeedTagToggle(feedId);

  const createTag = () =>
    Alert.prompt('New tag', undefined, (text) => {
      const name = text.trim();
      if (!name) return;
      const existing = tags.find((tag) => tag.name.toLowerCase() === name.toLowerCase());
      if (existing) toggle({ id: existing.id, name: existing.name, isNew: false }, true);
      else toggle({ id: newId(), name, isNew: true }, true);
    });

  return (
    <ScrollView style={[styles.sheet, { backgroundColor: theme.background }]} contentContainerStyle={styles.content}>
      {tags.map((tag) => {
        const checked = tag.feed_ids.includes(feedId);
        return (
          <CheckRow
            key={tag.id}
            label={tag.name}
            checked={checked}
            onPress={() => toggle({ id: tag.id, name: tag.name, isNew: false }, !checked)}
          />
        );
      })}
      <CheckRow label="New tag…" onPress={createTag} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sheet: { flexGrow: 0 },
  content: { paddingTop: space.xl, paddingBottom: space.l },
});
