import { useNavigation } from '@react-navigation/native';
import { ActionSheetIOS, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TopBar } from '../components/TopBar.tsx';
import { useCollectionActions } from '../data/collections.ts';
import { useCollections } from '../data/library.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

function Row({ label, onPress, onLongPress }: { label: string; onPress: () => void; onLongPress?: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
    >
      <Text style={[styles.label, { color: theme.textHigh }]}>{label}</Text>
      <Text style={{ color: theme.textLow }}>›</Text>
    </Pressable>
  );
}

export function LibraryScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const collections = useCollections().data ?? [];
  const actions = useCollectionActions();

  const rename = (id: string, name: string) =>
    Alert.prompt('Rename collection', undefined, (text) => {
      if (text.trim()) actions.rename(id, text);
    }, 'plain-text', name);

  const manage = (id: string, name: string) =>
    ActionSheetIOS.showActionSheetWithOptions(
      { options: ['Rename', 'Delete', 'Cancel'], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
      (index) => {
        if (index === 0) rename(id, name);
        if (index === 1) {
          Alert.alert(`Delete "${name}"?`, 'Its articles move to Bookmarks.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => actions.remove(id) },
          ]);
        }
      },
    );

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <TopBar title="Library" />
      <ScrollView>
        <Row label="Liked" onPress={() => navigation.navigate('Saved', { place: { kind: 'liked' } })} />
        <Row label="Bookmarks" onPress={() => navigation.navigate('Saved', { place: { kind: 'bookmarks' } })} />
        {collections.map((collection) => (
          <Row
            key={collection.id}
            label={collection.name}
            onPress={() => navigation.navigate('Saved', { place: { kind: 'collection', id: collection.id } })}
            onLongPress={() => manage(collection.id, collection.name)}
          />
        ))}
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            Alert.prompt('New collection', undefined, (text) => {
              if (text.trim()) actions.create(text);
            })
          }
          style={({ pressed }) => [styles.row, pressed ? { opacity: pressedOpacity } : null]}
        >
          <Text style={[styles.label, { color: theme.textMedium }]}>New collection</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: tapTarget + space.s, paddingHorizontal: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { fontSize: 17 },
});
