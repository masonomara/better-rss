import type { FeedCard, ItemCard } from '@better-rss/core/api.ts';

export type Row =
  | { type: 'item'; card: ItemCard }
  | { type: 'marker'; readAt: string | null }
  | { type: 'suggestion'; feed: FeedCard; slot: number };

export const SUGGESTION_SLOTS = [3, 8, 14] as const;

export function buildRows(
  items: readonly ItemCard[],
  marker: number | null,
  readAt: string | null,
  suggestions: readonly FeedCard[] = [],
): Row[] {
  const rows: Row[] = [];
  items.forEach((card, index) => {
    if (index === marker) rows.push({ type: 'marker', readAt });
    rows.push({ type: 'item', card });
    const slot = SUGGESTION_SLOTS.findIndex((position) => position === index + 1);
    const feed = slot === -1 ? undefined : suggestions[slot];
    if (feed) rows.push({ type: 'suggestion', feed, slot: slot + 1 });
  });
  return rows;
}

export const markerRowIndex = (rows: readonly Row[]): number => rows.findIndex((row) => row.type === 'marker');
