import type { ItemCard } from '@better-rss/core/api.ts';
import { ActionSheetIOS, Share } from 'react-native';
import { track } from '../lib/analytics.ts';
import { openInApp } from '../lib/safari.ts';

type Navigation = { navigate(screen: 'FeedPage', params: { feedId: string }): void };

type CardAction = { label: string; run: () => void };

export function cardActions(card: ItemCard, navigation: Navigation): CardAction[] {
  const url = card.url;
  const actions: CardAction[] = [];
  if (url) {
    actions.push({
      label: 'Share',
      run: () => {
        track('share', {});
        Share.share({ url });
      },
    });
  }
  actions.push({ label: 'View feed', run: () => navigation.navigate('FeedPage', { feedId: card.feed_id }) });
  if (url && card.reader_ready) actions.push({ label: 'Open in browser', run: () => openInApp(url) });
  return actions;
}

export function showCardActions(card: ItemCard, navigation: Navigation): void {
  const actions = cardActions(card, navigation);
  ActionSheetIOS.showActionSheetWithOptions(
    { options: [...actions.map((action) => action.label), 'Cancel'], cancelButtonIndex: actions.length },
    (index) => actions[index]?.run(),
  );
}
