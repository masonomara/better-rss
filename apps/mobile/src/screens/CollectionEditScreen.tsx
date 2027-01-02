import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '../components/AppText.tsx';
import { Field, PrimaryButton } from '../components/FormControls.tsx';
import { Icon } from '../components/Icon.tsx';
import { useCollectionActions } from '../data/collections.ts';
import { useCollections } from '../data/library.ts';
import { COLLECTION_COLORS, COLLECTION_ICONS, type CollectionColor, type CollectionIcon } from '../lib/api.ts';
import type { RootStackParams } from '../navigation.tsx';
import { accent, collectionColors, radii, space, tapTarget } from '../theme/tokens.ts';
import { useIsDark, useTheme } from '../theme/useTheme.ts';

export function CollectionEditScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'CollectionEdit'>) {
  const theme = useTheme();
  const dark = useIsDark();
  const actions = useCollectionActions();
  const collection = useCollections().data?.find((candidate) => candidate.id === route.params.id);
  const [name, setName] = useState(collection?.name ?? '');
  const [icon, setIcon] = useState<CollectionIcon>(collection?.icon ?? 'folder');
  const [color, setColor] = useState<CollectionColor>(collection?.color ?? 'grey');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await actions.update(route.params.id, { name, icon, color });
      navigation.goBack();
    } catch {
      Alert.alert('Could not save', 'That name may already be taken.');
    } finally {
      setBusy(false);
    }
  };

  const palette = collectionColors[color];

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.preview, { backgroundColor: dark ? palette.dark : palette.light }]}>
        <Icon name={icon} filled={false} color={palette.icon} size={28} />
      </View>
      <Field value={name} onChangeText={setName} placeholder="Name" autoCapitalize="sentences" maxLength={60} />
      <View style={styles.grid}>
        {COLLECTION_ICONS.map((candidate) => {
          const active = candidate === icon;
          return (
            <Pressable
              key={candidate}
              accessibilityRole="radio"
              accessibilityLabel={`${candidate} icon`}
              accessibilityState={{ selected: active }}
              onPress={() => setIcon(candidate)}
              style={[
                styles.cell,
                { backgroundColor: theme.surfaceOne, borderColor: active ? accent : theme.surfaceOne },
              ]}
            >
              <Icon name={candidate} filled={false} color={theme.textHigh} size={22} />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.dots}>
        {COLLECTION_COLORS.map((candidate) => {
          const active = candidate === color;
          return (
            <Pressable
              key={candidate}
              accessibilityRole="radio"
              accessibilityLabel={`${candidate} colour`}
              accessibilityState={{ selected: active }}
              onPress={() => setColor(candidate)}
              style={[
                styles.dot,
                {
                  backgroundColor: collectionColors[candidate].icon,
                  borderColor: active ? theme.textHigh : theme.background,
                },
              ]}
            />
          );
        })}
      </View>
      <AppText role="footnote" tone="low">
        Icon and colour show in your Library.
      </AppText>
      <PrimaryButton label="Save" busy={busy} onPress={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.l, gap: space.m },
  preview: {
    width: 64,
    height: 64,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: space.s,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  cell: {
    width: tapTarget + 8,
    height: tapTarget + 8,
    borderRadius: radii.card,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { flexDirection: 'row', gap: space.m, marginTop: space.s },
  dot: { width: 34, height: 34, borderRadius: 17, borderWidth: 3 },
});
