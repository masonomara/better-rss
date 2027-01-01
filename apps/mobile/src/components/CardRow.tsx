import type { ItemCard } from '../lib/api.ts';
import { audioAvailable } from '../lib/player.ts';
import { EpisodeRow } from './EpisodeRow.tsx';
import { ItemRow } from './ItemRow.tsx';
import { VideoRow } from './VideoRow.tsx';

export function CardRow({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  if (audioAvailable && card.feed_kind === 'podcast' && card.media_url)
    return <EpisodeRow card={card} onFeedPage={onFeedPage} />;
  return card.feed_kind === 'video' ? (
    <VideoRow card={card} onFeedPage={onFeedPage} />
  ) : (
    <ItemRow card={card} onFeedPage={onFeedPage} />
  );
}
