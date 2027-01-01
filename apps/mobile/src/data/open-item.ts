import { useNavigation } from '@react-navigation/native';
import { track } from '../lib/analytics.ts';
import type { ItemCard } from '../lib/api.ts';
import { openInApp } from '../lib/safari.ts';
import { youtubeVideoId } from '../lib/youtube.ts';
import { rememberCard } from './saved-card.ts';

export type OpenTarget = 'reader' | 'video' | 'browser' | null;

export function openTarget(card: Pick<ItemCard, 'feed_kind' | 'reader_ready' | 'url'>): OpenTarget {
  if (card.feed_kind === 'article' && (card.reader_ready || card.url)) return 'reader';
  if (card.feed_kind === 'video' && youtubeVideoId(card.url)) return 'video';
  return card.url ? 'browser' : null;
}

export function useOpenItem() {
  const navigation = useNavigation();
  return (card: ItemCard) => {
    const target = openTarget(card);
    if (target === 'reader') {
      navigation.navigate('Reader', { itemId: card.id });
    } else if (target === 'video') {
      // The screen reads the card from here at once, instead of fetching it.
      rememberCard(card);
      navigation.navigate('Video', { itemId: card.id });
    } else if (target === 'browser' && card.url) {
      track('article_open', { mode: 'browser', source: 'browser', extract_score: null });
      openInApp(card.url);
    }
  };
}
