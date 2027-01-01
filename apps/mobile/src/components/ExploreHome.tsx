import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { type FeedListKind, useExploreRow, useTopics } from '../data/explore.ts';
import { followsKey } from '../data/follows.ts';
import type { FollowSource } from '../lib/analytics.ts';
import type { FeedCard } from '../lib/api.ts';
import { usePullRefresh } from '../lib/use-pull-refresh.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
import { FeedTile } from './FeedTile.tsx';
import { HelpRow } from './HelpRow.tsx';

function Section({ title, onSeeAll, children }: { title: string; onSeeAll: () => void; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <AppText role="title2" emphasized tone="high" accessibilityRole="header">
          {title}
        </AppText>
        <Pressable
          accessibilityRole="button"
          onPress={onSeeAll}
          style={({ pressed }) => [styles.seeAll, pressed ? { opacity: pressedOpacity } : null]}
        >
          <AppText role="subheadline" tone="medium">
            See all
          </AppText>
        </Pressable>
      </View>
      {children}
    </View>
  );
}

function TileRow({ feeds, source }: { feeds: FeedCard[]; source: FollowSource }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
      {feeds.map((feed) => (
        <FeedTile key={feed.id} feed={feed} source={source} />
      ))}
    </ScrollView>
  );
}

export function ExploreHome() {
  const theme = useTheme();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const pull = usePullRefresh(() =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['explore'] }),
      queryClient.invalidateQueries({ queryKey: followsKey }),
    ]),
  );
  const topics = useTopics().data ?? [];
  const popular = useExploreRow('popular').data ?? [];
  const random = useExploreRow('random').data ?? [];

  const list = (kind: FeedListKind) => () => navigation.navigate('FeedList', { list: kind });

  return (
    <ScrollView
      refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />}
      contentContainerStyle={styles.content}
    >
      {topics.length > 0 ? (
        <Section title="Categories" onSeeAll={() => navigation.navigate('Topics')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
            {topics.slice(0, 12).map((topic) => (
              <Pressable
                key={topic.id}
                accessibilityRole="button"
                onPress={() => navigation.navigate('Topic', { topicId: topic.id })}
                style={({ pressed }) => [
                  styles.chip,
                  { backgroundColor: theme.surfaceOne },
                  pressed ? { opacity: pressedOpacity } : null,
                ]}
              >
                <AppText role="subheadline" emphasized tone="high">
                  {topic.name}
                </AppText>
              </Pressable>
            ))}
          </ScrollView>
        </Section>
      ) : null}
      {popular.length > 0 ? (
        <Section title="Popular" onSeeAll={list('popular')}>
          <TileRow feeds={popular} source="explore_popular" />
        </Section>
      ) : null}
      {random.length > 0 ? (
        <Section title="Random" onSeeAll={list('random')}>
          <TileRow feeds={random} source="random" />
        </Section>
      ) : null}
      <HelpRow />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxl },
  section: { marginTop: space.l },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.l },
  seeAll: { minHeight: tapTarget, justifyContent: 'center', paddingHorizontal: space.l },
  tiles: { paddingHorizontal: space.l },
  chip: { minHeight: 40, borderRadius: 20, paddingHorizontal: space.l, justifyContent: 'center', marginRight: space.s },
});
