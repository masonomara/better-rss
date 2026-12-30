import type { ItemCard } from '../lib/api.ts';
import { ItemRow } from './ItemRow.tsx';
import { VideoRow } from './VideoRow.tsx';

export function CardRow({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  return card.feed_kind === 'video' ? <VideoRow card={card} onFeedPage={onFeedPage} /> : <ItemRow card={card} onFeedPage={onFeedPage} />;
}
