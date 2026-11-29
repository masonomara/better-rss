import type { ItemCard } from '@better-rss/core/api.ts';
import { useNavigation } from '@react-navigation/native';
import { track } from '../lib/analytics.ts';
import { openInApp } from '../lib/safari.ts';

export type OpenTarget = 'reader' | 'browser' | null;

export function openTarget(card: Pick<ItemCard, 'feed_kind' | 'reader_ready' | 'url'>): OpenTarget {
  if (card.feed_kind === 'article' && (card.reader_ready || card.url)) return 'reader';
  return card.url ? 'browser' : null;
}

export function useOpenItem() {
  const navigation = useNavigation();
  return (card: ItemCard) => {
    const target = openTarget(card);
    if (target === 'reader') {
      navigation.navigate('Reader', { itemId: card.id });
    } else if (target === 'browser' && card.url) {
      track('article_open', { mode: 'browser', source: 'browser', extract_score: null });
      openInApp(card.url);
    }
  };
}
