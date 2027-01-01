import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import type { UseInfiniteQueryResult } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';
import type { FollowSource } from '../lib/analytics.ts';
import type { FeedCard } from '../lib/api.ts';
import { displaySection } from '../lib/feed-labels.ts';
import { usePullRefresh } from '../lib/use-pull-refresh.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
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
          <AppText role="headline" tone="high" numberOfLines={1}>
            {feed.title}
          </AppText>
          {section || feed.description ? (
            <AppText role="footnote" tone="medium" style={styles.description} numberOfLines={1}>
              {section ?? feed.description}
            </AppText>
          ) : null}
        </View>
      </Pressable>
      <FollowButton feed={feed} source={source} compact />
    </View>
  );
}

export function FeedList({ feeds, source }: { feeds: UseInfiniteQueryResult<FeedCard[]>; source: FollowSource }) {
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: space.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: space.l },
  text: { flex: 1, marginLeft: space.m, marginRight: space.s },
  description: { marginTop: space.xs },
});
