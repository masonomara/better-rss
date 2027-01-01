import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import { View } from 'react-native';
import { DisclosureRow } from '../components/DisclosureRow.tsx';
import { HelpRow } from '../components/HelpRow.tsx';
import { useTopics } from '../data/explore.ts';
import { useTheme } from '../theme/useTheme.ts';

export function TopicsScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const topics = [...(useTopics().data ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <FlashList
        data={topics}
        keyExtractor={(topic) => topic.id}
        renderItem={({ item }) => (
          <DisclosureRow label={item.name} onPress={() => navigation.navigate('Topic', { topicId: item.id })} />
        )}
        ListFooterComponent={<HelpRow />}
      />
    </View>
  );
}
