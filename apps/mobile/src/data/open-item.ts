import type { ItemCard } from '@better-rss/core/api.ts';
import { useNavigation } from '@react-navigation/native';
import { track } from '../lib/analytics.ts';
import { openInApp } from '../lib/safari.ts';

export type OpenTarget = 'reader' | 'browser' | null;

export function openTarget(card: ItemCard): OpenTarget {
  if (card.reader_ready) return 'reader';
  return card.url ? 'browser' : null;
}

export function useOpenItem() {
  const navigation = useNavigation();
  return (card: ItemCard) => {
    const target = openTarget(card);
    if (target === 'reader') {
      track('article_open', { mode: 'reader', extract_score: null });
      navigation.navigate('Reader', { itemId: card.id });
    } else if (target === 'browser' && card.url) {
      track('article_open', { mode: 'browser', extract_score: null });
      openInApp(card.url);
    }
  };
}
