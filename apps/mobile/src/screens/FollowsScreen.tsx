import type { FollowedFeed } from '@better-rss/core/api.ts';
import { displaySection } from '@better-rss/core/section.ts';
import { useNavigation } from '@react-navigation/native';
import { ActionSheetIOS, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useFollowToggle, useFollows } from '../data/follows.ts';
import { useTags } from '../data/tags.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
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
        style={({ pressed }) => [styles.text, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Text style={[styles.title, { color: theme.textHigh }]} numberOfLines={1}>
          {feed.title}
        </Text>
        {section ? (
          <Text style={[styles.section, { color: theme.textMedium }]} numberOfLines={1}>
            {section}
          </Text>
        ) : null}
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
  const tags = useTags().data ?? [];
  const feeds = follows.data ?? [];
  const tagged = tags.filter((tag) => tag.feed_ids.length > 0);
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
        refreshing={follows.isRefetching}
        onRefresh={() => follows.refetch()}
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
  text: { flex: 1, minHeight: tapTarget, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '600' },
  section: { fontSize: 13, marginTop: space.xs },
  more: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
  moreLabel: { fontSize: 22 },
  empty: { padding: space.xl, fontSize: 15, textAlign: 'center' },
});
