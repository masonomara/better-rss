import type { FollowedFeed } from '@better-rss/core/api.ts';
import { needsAttention } from '@better-rss/core/health-line.ts';
import { displaySection } from '@better-rss/core/section.ts';
import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef } from 'react';
import { ActionSheetIOS, Alert, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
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
    { id: feed.id, title: feed.title, section: feed.section, description: null, image_url: feed.image_url, kind: feed.kind },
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
            <Text style={[styles.title, { color: theme.textHigh }]} numberOfLines={1}>
              {feed.title}
            </Text>
          </View>
          {section ? (
            <Text style={[styles.section, { color: theme.textMedium }]} numberOfLines={1}>
              {section}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`More for ${feed.title}`}
        onPress={more}
        style={({ pressed }) => [styles.more, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Text style={[styles.moreLabel, { color: theme.textMedium }]}>…</Text>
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
  const exportFile = async () => {
    try {
      await exportOpml(feeds, tags);
    } catch {
      Alert.alert('Could not export', 'Something went wrong. Try again.');
    }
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
            <Text style={[styles.header, { color: theme.textMedium, backgroundColor: theme.background }]}>{section.title}</Text>
          ) : null
        }
        ListHeaderComponent={
          <View>
            {queued > 0 ? (
              <Text style={[styles.progress, { color: theme.textMedium }]}>{`Adding ${queued} feed${queued === 1 ? '' : 's'}…`}</Text>
            ) : null}
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" onPress={importFile} style={({ pressed }) => [styles.action, pressed ? { opacity: pressedOpacity } : null]}>
                <Text style={[styles.actionLabel, { color: theme.textHigh }]}>Import OPML</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={feeds.length === 0}
                onPress={exportFile}
                style={({ pressed }) => [styles.action, pressed ? { opacity: pressedOpacity } : null]}
              >
                <Text style={[styles.actionLabel, { color: feeds.length === 0 ? theme.textLow : theme.textHigh }]}>Export OPML</Text>
              </Pressable>
            </View>
          </View>
        }
        refreshing={pull.refreshing}
        onRefresh={pull.onRefresh}
        ListEmptyComponent={
          follows.isPending ? undefined : (
            <Text style={[styles.empty, { color: theme.textMedium }]}>You don't follow anything yet. Find feeds in Explore.</Text>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { fontSize: 13, fontWeight: '600', paddingHorizontal: space.l, paddingTop: space.l, paddingBottom: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.l, minHeight: tapTarget + space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: tapTarget },
  text: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: warning },
  title: { flexShrink: 1, fontSize: 17, fontWeight: '600' },
  section: { fontSize: 13, marginTop: space.xs },
  more: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
  moreLabel: { fontSize: 22 },
  progress: { fontSize: 14, paddingHorizontal: space.l, paddingTop: space.m },
  actions: { flexDirection: 'row', gap: space.l, paddingHorizontal: space.l, paddingTop: space.s },
  action: { minHeight: tapTarget, justifyContent: 'center' },
  actionLabel: { fontSize: 15, fontWeight: '600' },
  empty: { padding: space.xl, fontSize: 15, textAlign: 'center' },
});
