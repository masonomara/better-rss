import { useNavigation } from '@react-navigation/native';
// biome-ignore lint/correctness/useReactNativePlatformComponents: iOS-only until the Android phase (docs/03-scope.md).
import { ActionSheetIOS, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Disclosure } from '../components/AppText.tsx';
import { Icon, type IconName } from '../components/Icon.tsx';
import { TopBar } from '../components/TopBar.tsx';
import { useCollectionActions } from '../data/collections.ts';
import { useCollections } from '../data/library.ts';
import type { CollectionColor } from '../lib/api.ts';
import { collectionColors, pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useIsDark, useTheme } from '../theme/useTheme.ts';

function Row({
  icon,
  color,
  label,
  onPress,
  onLongPress,
}: {
  icon: IconName;
  color?: CollectionColor;
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const theme = useTheme();
  const dark = useIsDark();
  const palette = color ? collectionColors[color] : null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
    >
      <View
        style={[styles.tile, { backgroundColor: palette ? (dark ? palette.dark : palette.light) : theme.surfaceOne }]}
      >
        <Icon name={icon} filled={false} color={palette ? palette.icon : theme.textHigh} size={18} />
      </View>
      <AppText role="body" tone="high" style={styles.grow}>
        {label}
      </AppText>
      <Disclosure />
    </Pressable>
  );
}

export function LibraryScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const collections = useCollections().data ?? [];
  const actions = useCollectionActions();

  const manage = (id: string, name: string) =>
    ActionSheetIOS.showActionSheetWithOptions(
      { options: ['Edit', 'Delete', 'Cancel'], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
      (index) => {
        if (index === 0) navigation.navigate('CollectionEdit', { id });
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
        <Row icon="like" label="Liked" onPress={() => navigation.navigate('Saved', { place: { kind: 'liked' } })} />
        <Row
          icon="bookmark"
          label="Bookmarks"
          onPress={() => navigation.navigate('Saved', { place: { kind: 'bookmarks' } })}
        />
        {collections.map((collection) => (
          <Row
            key={collection.id}
            icon={collection.icon}
            color={collection.color}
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
          <AppText role="body" tone="medium">
            New collection
          </AppText>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: tapTarget + space.s,
    paddingHorizontal: space.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  grow: { flex: 1 },
  tile: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
});
