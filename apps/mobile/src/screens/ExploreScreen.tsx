import type { AddFeedResponse } from '@better-rss/core/api.ts';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedPreview, FeedPreviewSkeleton } from '../components/FeedPreview.tsx';
import { useAddFeed } from '../data/add-feed.ts';
import type { TabParams } from '../navigation.tsx';
import { radii, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

const errorLine = (response: Extract<AddFeedResponse, { result: 'error' }>) => {
  switch (response.reason) {
    case 'invalid_url':
      return "That isn't a link.";
    case 'rate_limited':
      return 'Try again in a few minutes.';
    default:
      return `Couldn't reach ${response.domain ?? 'that site'}.`;
  }
};

export function ExploreScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const add = useAddFeed();
  const response = add.data;
  const route = useRoute<RouteProp<TabParams, 'Explore'>>();
  const navigation = useNavigation<BottomTabNavigationProp<TabParams, 'Explore'>>();
  const linked = route.params?.url;
  const { mutate } = add;

  useEffect(() => {
    if (!linked) return;
    setText(linked);
    mutate(linked);
    navigation.setParams({ url: undefined });
  }, [linked, mutate, navigation]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top + space.m }]}>
      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={() => add.mutate(text.trim())}
        placeholder="Paste a link"
        placeholderTextColor={theme.textLow}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="go"
        clearButtonMode="while-editing"
        style={[styles.input, { backgroundColor: theme.surfaceOne, color: theme.textHigh }]}
      />
      {add.isPending ? <FeedPreviewSkeleton /> : null}
      {!add.isPending && (response?.result === 'found' || response?.result === 'discovered') ? <FeedPreview feed={response.feed} /> : null}
      {!add.isPending && response?.result === 'no_feed' ? (
        <Text style={[styles.line, { color: theme.textMedium }]}>{response.domain} doesn't publish a feed.</Text>
      ) : null}
      {!add.isPending && response?.result === 'error' ? (
        <Text style={[styles.line, { color: theme.textMedium }]}>{errorLine(response)}</Text>
      ) : null}
      {!add.isPending && add.isError ? (
        <Text style={[styles.line, { color: theme.textMedium }]}>Couldn't reach Better RSS.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space.l },
  input: { minHeight: tapTarget, borderRadius: radii.card, paddingHorizontal: space.l, fontSize: 17 },
  line: { fontSize: 15, marginTop: space.l },
});
