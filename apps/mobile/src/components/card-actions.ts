import type { ItemCard } from '../lib/api.ts';
import { Share } from 'react-native';
import { device, hasClipboard } from '../lib/device.ts';
import { track } from '../lib/analytics.ts';
import { openInApp } from '../lib/safari.ts';

type Navigation = { navigate(screen: 'FeedPage', params: { feedId: string }): void };

export type CardActionId = 'share' | 'copy' | 'feed' | 'browser';
export type CardAction = { id: CardActionId; label: string; symbol: string; run: () => void };

export function cardActions(card: ItemCard, navigation: Navigation): CardAction[] {
  const url = card.url;
  const actions: CardAction[] = [];
  if (url) {
    actions.push({
      id: 'share',
      label: 'Share',
      symbol: 'square.and.arrow.up',
      run: () => {
        track('share', {});
        Share.share({ url });
      },
    });
    if (hasClipboard) actions.push({ id: 'copy', label: 'Copy link', symbol: 'link', run: () => device.copy(url) });
  }
  actions.push({
    id: 'feed',
    label: 'View feed',
    symbol: 'dot.radiowaves.up.forward',
    run: () => navigation.navigate('FeedPage', { feedId: card.feed_id }),
  });
  // Videos play in the app, so this is their way out to YouTube too.
  if (url && (card.reader_ready || card.feed_kind === 'article' || card.feed_kind === 'video')) {
    actions.push({ id: 'browser', label: 'Open in browser', symbol: 'safari', run: () => openInApp(url) });
  }
  return actions;
}
