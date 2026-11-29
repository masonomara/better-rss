import type { FeedCard } from '@better-rss/core/api.ts';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { track } from '../lib/analytics.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { FeedListRow } from './FeedListRow.tsx';

export function SuggestionRow({ feed, slot }: { feed: FeedCard; slot: number }) {
  const theme = useTheme();
  useEffect(() => {
    track('inline_impression', { slot });
  }, [slot]);
  return (
    <View style={[styles.frame, { backgroundColor: theme.surfaceOne }]}>
      <FeedListRow feed={feed} source="inline" />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { marginVertical: space.s },
});
