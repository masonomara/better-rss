import { looksLikeUrl } from '../lib/url.ts';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, TextInput, View } from 'react-native';
import { AppText } from '../components/AppText.tsx';
import { ExploreHome } from '../components/ExploreHome.tsx';
import { SearchResults } from '../components/SearchResults.tsx';
import { TopBar } from '../components/TopBar.tsx';
import { useDiscover } from '../data/add-feed.ts';
import { useSearch } from '../data/search.ts';
import { useDebounced } from '../lib/use-debounced.ts';
import type { TabParams } from '../navigation.tsx';
import { accent, radii, space, tapTarget } from '../theme/tokens.ts';
import { typography } from '../theme/typography.ts';
import { useTheme } from '../theme/useTheme.ts';

const SEARCH_DELAY_MS = 250;
const DISCOVER_DELAY_MS = 800;

export function ExploreScreen() {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [forced, setForced] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const trimmed = text.trim();
  const isUrl = looksLikeUrl(trimmed);
  const query = useDebounced(trimmed, SEARCH_DELAY_MS);
  const pastedUrl = useDebounced(isUrl ? trimmed : '', DISCOVER_DELAY_MS);
  const discoverInput = forced || pastedUrl;
  const discover = useDiscover(discoverInput, isUrl ? isPrivate : false);
  const { feeds, topics } = useSearch(query);
  const route = useRoute<RouteProp<TabParams, 'Explore'>>();
  const navigation = useNavigation<BottomTabNavigationProp<TabParams, 'Explore'>>();
  const linked = route.params?.url;

  useEffect(() => {
    if (!isUrl && isPrivate) setIsPrivate(false);
  }, [isUrl, isPrivate]);

  useEffect(() => {
    if (!linked) return;
    setText(linked);
    setForced(linked);
    navigation.setParams({ url: undefined });
  }, [linked, navigation]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <TopBar title="Explore" />
      <TextInput
        value={text}
        onChangeText={(value) => {
          setText(value);
          setForced('');
        }}
        onSubmitEditing={() => setForced(trimmed)}
        placeholder="Search or paste a link"
        placeholderTextColor={theme.textLow}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="go"
        clearButtonMode="while-editing"
        style={[styles.input, { backgroundColor: theme.surfaceOne, color: theme.textHigh }]}
      />
      {isUrl ? (
        <View style={styles.privateRow}>
          <AppText role="subheadline" tone="medium">
            Private
          </AppText>
          <Switch
            accessibilityLabel="Private feed"
            value={isPrivate}
            onValueChange={setIsPrivate}
            trackColor={{ true: accent }}
          />
        </View>
      ) : null}
      {trimmed ? (
        <SearchResults discover={discover} discoverActive={discoverInput !== ''} feeds={feeds} topics={topics} />
      ) : (
        <ExploreHome />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  input: { ...typography.body, minHeight: tapTarget, borderRadius: radii.card, marginHorizontal: space.l, marginTop: space.s, paddingHorizontal: space.l },
  privateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: space.l, marginTop: space.s, minHeight: tapTarget },
});
