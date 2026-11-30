import type { FeedCard } from '@better-rss/core/api.ts';
import { displaySection } from '@better-rss/core/section.ts';
import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import type { UseInfiniteQueryResult } from '@tanstack/react-query';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { FollowSource } from '../lib/analytics.ts';
import { usePullRefresh } from '../lib/use-pull-refresh.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { FeedImage } from './FeedImage.tsx';
import { FollowButton } from './FollowButton.tsx';
import { HelpRow } from './HelpRow.tsx';

export function FeedListRow({ feed, source }: { feed: FeedCard; source: FollowSource }) {
  const theme = useTheme();
  const navigation = useNavigation();
  const section = displaySection(feed.section);
  return (
    <View style={[styles.row, { borderColor: theme.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={feed.title}
        onPress={() => navigation.navigate('FeedPage', { feedId: feed.id })}
        style={({ pressed }) => [styles.main, pressed ? { backgroundColor: theme.surfaceOne } : null]}
      >
        <FeedImage feed={feed} size={48} />
        <View style={styles.text}>
          <Text style={[styles.title, { color: theme.textHigh }]} numberOfLines={1}>
            {feed.title}
          </Text>
          {section || feed.description ? (
            <Text style={[styles.description, { color: theme.textMedium }]} numberOfLines={1}>
              {section ?? feed.description}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <FollowButton feed={feed} source={source} compact />
    </View>
  );
}

export function FeedRowList({ feeds, source }: { feeds: UseInfiniteQueryResult<FeedCard[]>; source: FollowSource }) {
  const theme = useTheme();
  const pull = usePullRefresh(() => feeds.refetch());
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlashList
        data={feeds.data ?? []}
        keyExtractor={(feed) => feed.id}
        renderItem={({ item }) => <FeedListRow feed={item} source={source} />}
        onEndReached={() => {
          if (feeds.hasNextPage && !feeds.isFetchingNextPage) feeds.fetchNextPage();
        }}
        refreshing={pull.refreshing}
        onRefresh={pull.onRefresh}
        ListFooterComponent={<HelpRow />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: space.l },
  text: { flex: 1, marginLeft: space.m, marginRight: space.s },
  title: { fontSize: 16, fontWeight: '600' },
  description: { fontSize: 13, marginTop: space.xs },
});
