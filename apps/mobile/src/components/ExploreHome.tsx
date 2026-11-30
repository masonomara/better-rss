import type { FeedCard } from '@better-rss/core/api.ts';
import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useExploreRow, useTopics, type FeedListKind } from '../data/explore.ts';
import { followsKey } from '../data/follows.ts';
import type { FollowSource } from '../lib/analytics.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { FeedTile } from './FeedTile.tsx';
import { HelpRow } from './HelpRow.tsx';

function Section({ title, onSeeAll, children }: { title: string; onSeeAll: () => void; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.textHigh }]}>
          {title}
        </Text>
        <Pressable accessibilityRole="button" onPress={onSeeAll} style={({ pressed }) => [styles.seeAll, pressed ? { opacity: pressedOpacity } : null]}>
          <Text style={{ color: theme.textMedium }}>See all</Text>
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
  const [refreshing, setRefreshing] = useState(false);
  const topics = useTopics().data ?? [];
  const popular = useExploreRow('popular').data ?? [];
  const random = useExploreRow('random').data ?? [];

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['explore'] }), queryClient.invalidateQueries({ queryKey: followsKey })]);
    setRefreshing(false);
  };

  const list = (kind: FeedListKind) => () => navigation.navigate('FeedList', { list: kind });

  return (
    <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />} contentContainerStyle={styles.content}>
      {topics.length > 0 ? (
        <Section title="Categories" onSeeAll={() => navigation.navigate('Topics')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
            {topics.slice(0, 12).map((topic) => (
              <Pressable
                key={topic.id}
                accessibilityRole="button"
                onPress={() => navigation.navigate('Topic', { topicId: topic.id })}
                style={({ pressed }) => [styles.chip, { backgroundColor: theme.surfaceOne }, pressed ? { opacity: pressedOpacity } : null]}
              >
                <Text style={[styles.chipLabel, { color: theme.textHigh }]}>{topic.name}</Text>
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
  sectionTitle: { fontSize: 20, fontWeight: '700' },
  seeAll: { minHeight: tapTarget, justifyContent: 'center', paddingHorizontal: space.l },
  tiles: { paddingHorizontal: space.l },
  chip: { minHeight: 40, borderRadius: 20, paddingHorizontal: space.l, justifyContent: 'center', marginRight: space.s },
  chipLabel: { fontSize: 15, fontWeight: '600' },
});
