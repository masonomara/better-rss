import type { FollowedFeed } from '@better-rss/core/api.ts';
import { displaySection } from '@better-rss/core/section.ts';
import { FlashList } from '@shopify/flash-list';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFollowToggle, useFollows } from '../data/follows.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

function FeedRow({ feed }: { feed: FollowedFeed }) {
  const theme = useTheme();
  const section = displaySection(feed.section);
  const toggle = useFollowToggle(
    { id: feed.id, title: feed.title, section: feed.section, description: null, image_url: feed.image_url, kind: feed.kind },
    'follows',
  );
  return (
    <View style={[styles.row, { borderColor: theme.border }]}>
      <View style={styles.text}>
        <Text style={[styles.title, { color: theme.textHigh }]} numberOfLines={1}>
          {feed.title}
        </Text>
        {section ? (
          <Text style={[styles.section, { color: theme.textMedium }]} numberOfLines={1}>
            {section}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => toggle(false)}
        style={({ pressed }) => [styles.unfollow, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Text style={[styles.unfollowLabel, { color: theme.textMedium }]}>Unfollow</Text>
      </Pressable>
    </View>
  );
}

export function FollowsScreen() {
  const theme = useTheme();
  const follows = useFollows();
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlashList
        data={follows.data ?? []}
        keyExtractor={(feed) => feed.id}
        renderItem={({ item }) => <FeedRow feed={item} />}
        refreshing={follows.isRefetching}
        onRefresh={() => follows.refetch()}
        ListEmptyComponent={
          follows.isPending ? null : (
            <Text style={[styles.empty, { color: theme.textMedium }]}>You don't follow anything yet. Find feeds in Explore.</Text>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.l, minHeight: tapTarget + space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  text: { flex: 1 },
  title: { fontSize: 17, fontWeight: '600' },
  section: { fontSize: 13, marginTop: space.xs },
  unfollow: { minHeight: tapTarget, justifyContent: 'center', paddingLeft: space.l },
  unfollowLabel: { fontSize: 15 },
  empty: { padding: space.xl, fontSize: 15, textAlign: 'center' },
});
