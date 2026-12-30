import type { AddFeedResponse, FeedCard, Topic } from '../lib/api.ts';
import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { track } from '../lib/analytics.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText, Disclosure } from './AppText.tsx';
import { FeedListRow } from './FeedListRow.tsx';
import { FeedPreview, FeedPreviewSkeleton } from './FeedPreview.tsx';
import { HelpRow } from './HelpRow.tsx';

type Entry =
  | { kind: 'add'; url: string }
  | { kind: 'skeleton' }
  | { kind: 'preview'; feed: FeedCard }
  | { kind: 'line'; text: string }
  | { kind: 'feed'; feed: FeedCard }
  | { kind: 'topic'; topic: Topic }
  | { kind: 'help' };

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

function discoverEntries(discover: UseQueryResult<AddFeedResponse>, active: boolean): Entry[] {
  if (!active) return [];
  if (discover.isFetching && !discover.data) return [{ kind: 'skeleton' }];
  const response = discover.data;
  if (discover.isError) return [{ kind: 'line', text: "Couldn't reach Better RSS." }];
  if (!response) return [];
  if (response.result === 'no_feed') return [{ kind: 'line', text: `${response.domain} doesn't publish a feed.` }];
  if (response.result === 'error') return [{ kind: 'line', text: errorLine(response) }];
  return [{ kind: 'preview', feed: response.feed }];
}

export function SearchResults({
  discover,
  discoverActive,
  addUrl,
  onAddUrl,
  feeds,
  topics,
}: {
  discover: UseQueryResult<AddFeedResponse>;
  discoverActive: boolean;
  addUrl?: string | null;
  onAddUrl?: (url: string) => void;
  feeds: UseQueryResult<FeedCard[]>;
  topics: UseQueryResult<Topic[]>;
}) {
  const theme = useTheme();
  const navigation = useNavigation();
  const lead: Entry[] = discoverActive
    ? discoverEntries(discover, true)
    : addUrl
      ? [{ kind: 'add', url: addUrl }]
      : [];
  const previewId = lead[0]?.kind === 'preview' ? lead[0].feed.id : null;
  const feedEntries: Entry[] = (feeds.data ?? []).filter((feed) => feed.id !== previewId).map((feed) => ({ kind: 'feed', feed }));
  const topicEntries: Entry[] = (topics.data ?? []).map((topic) => ({ kind: 'topic', topic }));
  const results = [...feedEntries, ...topicEntries];
  const searched = feeds.isSuccess && topics.isSuccess && !feeds.isFetching && !topics.isFetching;
  const discovering = discoverActive && discover.isFetching;
  const empty = searched && !discovering && results.length === 0 && lead.every((entry) => entry.kind === 'line');
  const data: Entry[] = [
    ...lead,
    ...results,
    ...(empty && lead.length === 0 ? [{ kind: 'line', text: 'No feeds match.' } as const] : []),
    { kind: 'help' },
  ];

  useEffect(() => {
    if (empty) track('search_empty', {});
  }, [empty]);

  return (
    <FlashList
      data={data}
      keyboardShouldPersistTaps="handled"
      keyExtractor={(entry, index) =>
        entry.kind === 'feed' || entry.kind === 'preview'
          ? `${entry.kind}:${entry.feed.id}`
          : entry.kind === 'topic'
            ? `topic:${entry.topic.id}`
            : entry.kind === 'add'
              ? `add:${entry.url}`
              : `${entry.kind}:${index}`
      }
      renderItem={({ item }) => {
        switch (item.kind) {
          case 'add':
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => onAddUrl?.(item.url)}
                style={({ pressed }) => [styles.topic, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
              >
                <AppText role="headline" tone="accent">
                  Add link
                </AppText>
                <Disclosure />
              </Pressable>
            );
          case 'skeleton':
            return <FeedPreviewSkeleton />;
          case 'preview':
            return <FeedPreview feed={item.feed} source="url" />;
          case 'line':
            return (
              <AppText role="subheadline" tone="medium" style={styles.line}>
                {item.text}
              </AppText>
            );
          case 'feed':
            return <FeedListRow feed={item.feed} source="search" />;
          case 'topic':
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('Topic', { topicId: item.topic.id })}
                style={({ pressed }) => [styles.topic, { borderColor: theme.border }, pressed ? { opacity: pressedOpacity } : null]}
              >
                <AppText role="body" tone="high">
                  {item.topic.name}
                </AppText>
                <Disclosure />
              </Pressable>
            );
          case 'help':
            return <HelpRow />;
        }
      }}
    />
  );
}

const styles = StyleSheet.create({
  line: { margin: space.l },
  topic: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: tapTarget + space.s, paddingHorizontal: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
});
