import { FlashList } from '@shopify/flash-list';
import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Disclosure } from '../components/AppText.tsx';
import { HelpRow } from '../components/HelpRow.tsx';
import { useTopics } from '../data/explore.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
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
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('Topic', { topicId: item.id })}
            style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
          >
            <AppText role="body" tone="high">
              {item.name}
            </AppText>
            <Disclosure />
          </Pressable>
        )}
        ListFooterComponent={<HelpRow />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: tapTarget + space.s, paddingHorizontal: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
});
