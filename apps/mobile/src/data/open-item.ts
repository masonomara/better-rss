import type { ItemCard } from '@better-rss/core/api.ts';
import { useNavigation } from '@react-navigation/native';
import { track } from '../lib/analytics.ts';
import { openInApp } from '../lib/safari.ts';

export function useOpenItem() {
  const navigation = useNavigation();
  return (card: ItemCard) => {
    if (card.reader_ready) {
      track('article_open', { mode: 'reader', extract_score: null });
      navigation.navigate('Reader', { itemId: card.id });
    } else if (card.url) {
      track('article_open', { mode: 'browser', extract_score: null });
      openInApp(card.url);
    }
  };
}
