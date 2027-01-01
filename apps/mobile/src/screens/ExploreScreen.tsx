import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { Keyboard, Modal, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { AppText } from '../components/AppText.tsx';
import { ExploreHome } from '../components/ExploreHome.tsx';
import { LinkButton, PrimaryButton } from '../components/FormControls.tsx';
import { SearchResults } from '../components/SearchResults.tsx';
import { TopBar } from '../components/TopBar.tsx';
import { type DiscoverRequest, useDiscover } from '../data/add-feed.ts';
import { useSearch } from '../data/search.ts';
import { isPrivateFeedUrl, looksLikeUrl } from '../lib/url.ts';
import type { TabParams } from '../navigation.tsx';
import { accent, radii, space, tapTarget } from '../theme/tokens.ts';
import { typography } from '../theme/typography.ts';
import { useTheme } from '../theme/useTheme.ts';

const SEARCH_DELAY_MS = 250;

/** `value`, once it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export function ExploreScreen() {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [confirmed, setConfirmed] = useState<DiscoverRequest | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [pendingPrivate, setPendingPrivate] = useState(false);
  const trimmed = text.trim();
  const isUrl = looksLikeUrl(trimmed);
  const query = useDebounced(isUrl ? '' : trimmed, SEARCH_DELAY_MS);
  const discover = useDiscover(confirmed);
  const { feeds, topics } = useSearch(query);
  const route = useRoute<RouteProp<TabParams, 'Explore'>>();
  const navigation = useNavigation<BottomTabNavigationProp<TabParams, 'Explore'>>();
  const linked = route.params?.url;
  const forcedPrivate = pendingUrl !== null && isPrivateFeedUrl(pendingUrl);

  const openConfirm = (url: string) => {
    Keyboard.dismiss();
    setPendingPrivate(isPrivateFeedUrl(url));
    setPendingUrl(url);
  };

  const closeConfirm = () => setPendingUrl(null);

  const confirmAdd = () => {
    if (!pendingUrl) return;
    setConfirmed({ url: pendingUrl, isPrivate: forcedPrivate || pendingPrivate });
    setPendingUrl(null);
  };

  useEffect(() => {
    if (!linked) return;
    setText(linked);
    setConfirmed(null);
    setPendingPrivate(isPrivateFeedUrl(linked));
    setPendingUrl(linked);
    navigation.setParams({ url: undefined });
  }, [linked, navigation]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <TopBar title="Explore" />
      <TextInput
        value={text}
        onChangeText={(value) => {
          setText(value);
          setConfirmed(null);
        }}
        onSubmitEditing={() => {
          if (isUrl) openConfirm(trimmed);
        }}
        placeholder="Search or paste a link"
        placeholderTextColor={theme.textLow}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="go"
        clearButtonMode="while-editing"
        style={[styles.input, { backgroundColor: theme.surfaceOne, color: theme.textHigh }]}
      />
      {trimmed ? (
        <SearchResults
          discover={discover}
          discoverActive={confirmed !== null}
          addUrl={isUrl && confirmed === null ? trimmed : null}
          onAddUrl={openConfirm}
          feeds={feeds}
          topics={topics}
        />
      ) : (
        <ExploreHome />
      )}
      <Modal visible={pendingUrl !== null} transparent animationType="fade" onRequestClose={closeConfirm}>
        <View style={styles.modalCenter}>
          <Pressable
            accessibilityLabel="Cancel"
            onPress={closeConfirm}
            style={[StyleSheet.absoluteFill, styles.backdrop]}
          />
          <View style={[styles.modalCard, { backgroundColor: theme.background }]}>
            <AppText role="headline" tone="high">
              Add feed
            </AppText>
            <AppText role="footnote" tone="medium" numberOfLines={3} style={styles.modalUrl}>
              {pendingUrl}
            </AppText>
            <View style={styles.privateRow}>
              <AppText role="subheadline" tone="high">
                Private
              </AppText>
              <Switch
                accessibilityLabel="Private feed"
                value={forcedPrivate || pendingPrivate}
                disabled={forcedPrivate}
                onValueChange={setPendingPrivate}
                trackColor={{ true: accent }}
              />
            </View>
            <PrimaryButton label="Add" onPress={confirmAdd} />
            <LinkButton label="Cancel" onPress={closeConfirm} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  input: {
    ...typography.body,
    minHeight: tapTarget,
    borderRadius: radii.card,
    marginHorizontal: space.l,
    marginTop: space.s,
    paddingHorizontal: space.l,
  },
  modalCenter: { flex: 1, justifyContent: 'center', paddingHorizontal: space.xl },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.45)' },
  modalCard: { borderRadius: radii.sheet, padding: space.xl, gap: space.m },
  modalUrl: { marginTop: -space.xs },
  privateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: tapTarget },
});
