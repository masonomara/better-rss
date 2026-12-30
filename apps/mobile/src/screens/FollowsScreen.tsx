import type { FollowedFeed } from '../lib/api.ts';
import { needsAttention } from '../lib/health-line.ts';
import { displaySection } from '../lib/section.ts';
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef } from 'react';
import { ActionSheetIOS, Alert, Pressable, SectionList, StyleSheet, View } from 'react-native';
import { AppText } from '../components/AppText.tsx';
import { FeedImage } from '../components/FeedImage.tsx';
import { useFollowToggle, useFollows } from '../data/follows.ts';
import { dismissImportReport, exportOpml, pickAndImport, useImportStatus, useRefreshAfterImport } from '../data/opml.ts';
import { useTags } from '../data/tags.ts';
import { usePullRefresh } from '../lib/use-pull-refresh.ts';
import { authMessage } from '../auth/account.ts';
import { pressedOpacity, space, tapTarget, warning } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

function FeedRow({ feed }: { feed: FollowedFeed }) {
  const theme = useTheme();
  const navigation = useNavigation();
  const section = displaySection(feed.section);
  const toggle = useFollowToggle(
    {
      id: feed.id,
      title: feed.title,
      section: feed.section,
      description: null,
      image_url: feed.image_url,
      kind: feed.kind,
      is_private: feed.is_private,
    },
    'follows',
  );
  const more = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      { options: ['View feed', 'Tags…', 'Unfollow', 'Cancel'], destructiveButtonIndex: 2, cancelButtonIndex: 3 },
      (index) => {
        if (index === 0) navigation.navigate('FeedPage', { feedId: feed.id });
        if (index === 1) navigation.navigate('FeedTags', { feedId: feed.id });
        if (index === 2) toggle(false);
      },
    );
  return (
    <View style={[styles.row, { borderColor: theme.border }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => navigation.navigate('FeedPage', { feedId: feed.id })}
        style={({ pressed }) => [styles.main, pressed ? { opacity: pressedOpacity } : null]}
      >
        <FeedImage feed={feed} size={32} />
        <View style={styles.text}>
          <View style={styles.titleRow}>
            {needsAttention(feed.health) ? <View accessibilityLabel="Not updating" style={styles.dot} /> : null}
            <AppText role="headline" tone="high" style={styles.title} numberOfLines={1}>
              {feed.title}
            </AppText>
            {feed.is_private ? (
              <View style={[styles.badge, { borderColor: theme.border }]}>
                <AppText role="caption1" emphasized tone="medium" chrome>
                  Private
                </AppText>
              </View>
            ) : null}
          </View>
          {section ? (
            <AppText role="footnote" tone="medium" style={styles.section} numberOfLines={1}>
              {section}
            </AppText>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`More for ${feed.title}`}
        onPress={more}
        style={({ pressed }) => [styles.more, pressed ? { opacity: pressedOpacity } : null]}
      >
        <AppText role="title2" tone="medium" chrome>
          …
        </AppText>
      </Pressable>
    </View>
  );
}

export function FollowsScreen() {
  const theme = useTheme();
  const follows = useFollows();
  const pull = usePullRefresh(() => follows.refetch());
  const tags = useTags().data ?? [];
  const feeds = follows.data ?? [];
  const tagged = tags.filter((tag) => tag.feed_ids.length > 0);
  const status = useImportStatus(true);
  const refreshAfterImport = useRefreshAfterImport();
  const queued = status.data?.queued ?? 0;
  const wasQueued = useRef(0);
  const reported = useRef(false);

  useEffect(() => {
    if (wasQueued.current > 0 && queued < wasQueued.current) refreshAfterImport();
    wasQueued.current = queued;
  }, [queued, refreshAfterImport]);

  useEffect(() => {
    const unresolved = status.data?.unresolved ?? [];
    if (reported.current || unresolved.length === 0) return;
    reported.current = true;
    Alert.alert("Couldn't find a feed for these sites", unresolved.slice(0, 15).join('\n'), [
      { text: 'OK', onPress: () => dismissImportReport().then(refreshAfterImport) },
    ]);
  }, [status.data?.unresolved, refreshAfterImport]);

  const importFile = async () => {
    try {
      const result = await pickAndImport();
      if (!result) return;
      await refreshAfterImport();
      Alert.alert(
        `Following ${result.followed}`,
        result.queued > 0 ? `Adding ${result.queued} more in the background.` : undefined,
      );
    } catch (error) {
      Alert.alert('Could not import', error instanceof Error ? error.message || authMessage(error) : 'Something went wrong. Try again.');
    }
  };
  const runExport = async () => {
    try {
      await exportOpml(feeds, tags);
    } catch {
      Alert.alert('Could not export', 'Something went wrong. Try again.');
    }
  };
  const exportFile = () => {
    if (feeds.some((feed) => feed.is_private)) {
      Alert.alert('Export private feeds?', 'The file includes your private feed links.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Export', onPress: () => void runExport() },
      ]);
      return;
    }
    void runExport();
  };

  const sections =
    tagged.length === 0
      ? [{ title: '', data: feeds }]
      : [
          ...tagged.map((tag) => ({ title: tag.name, data: feeds.filter((feed) => tag.feed_ids.includes(feed.id)) })),
          { title: 'Not tagged', data: feeds.filter((feed) => !tagged.some((tag) => tag.feed_ids.includes(feed.id))) },
        ].filter((section) => section.data.length > 0);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <SectionList
        sections={sections}
        keyExtractor={(feed, index) => `${feed.id}:${index}`}
        renderItem={({ item }) => <FeedRow feed={item} />}
        renderSectionHeader={({ section }) =>
          section.title ? (
            <AppText role="footnote" emphasized tone="medium" accessibilityRole="header" style={[styles.header, { backgroundColor: theme.background }]}>
              {section.title}
            </AppText>
          ) : null
        }
        ListHeaderComponent={
          <View>
            {queued > 0 ? (
              <AppText role="footnote" tabular tone="medium" style={styles.progress}>
                {`Adding ${queued} feed${queued === 1 ? '' : 's'}…`}
              </AppText>
            ) : null}
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" onPress={importFile} style={({ pressed }) => [styles.action, pressed ? { opacity: pressedOpacity } : null]}>
                <AppText role="subheadline" emphasized tone="high">
                  Import OPML
                </AppText>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={feeds.length === 0}
                onPress={exportFile}
                style={({ pressed }) => [styles.action, pressed ? { opacity: pressedOpacity } : null]}
              >
                <AppText role="subheadline" emphasized tone={feeds.length === 0 ? 'low' : 'high'}>
                  Export OPML
                </AppText>
              </Pressable>
            </View>
          </View>
        }
        refreshing={pull.refreshing}
        onRefresh={pull.onRefresh}
        ListEmptyComponent={
          follows.isPending ? undefined : (
            <AppText role="subheadline" tone="medium" style={styles.empty}>
              You don't follow anything yet. Find feeds in Explore.
            </AppText>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: space.l, paddingTop: space.l, paddingBottom: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.l, minHeight: tapTarget + space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: tapTarget },
  text: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: warning },
  title: { flexShrink: 1 },
  badge: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: space.s, paddingVertical: 2 },
  section: { marginTop: space.xs },
  more: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
  progress: { paddingHorizontal: space.l, paddingTop: space.m },
  actions: { flexDirection: 'row', gap: space.l, paddingHorizontal: space.l, paddingTop: space.s },
  action: { minHeight: tapTarget, justifyContent: 'center' },
  empty: { padding: space.xl, textAlign: 'center' },
});
