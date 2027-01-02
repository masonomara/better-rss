import { useQuery } from '@tanstack/react-query';
import type { ItemCard } from '../lib/api.ts';
import { supabase } from '../lib/supabase.ts';

const remembered = new Map<number, ItemCard>();

export function rememberCard(card: ItemCard): void {
  remembered.set(card.id, card);
}

export function useItemCard(itemId: number) {
  return useQuery({
    queryKey: ['item-card', itemId],
    queryFn: async (): Promise<ItemCard | null> => {
      const known = remembered.get(itemId);
      if (known) return known;
      const { data, error } = await supabase.from('item_cards').select('*').eq('id', itemId).maybeSingle();
      if (error) throw error;
      if (!data || data.id === null || data.feed_id === null || data.sort_at === null || data.feed_kind === null)
        return null;
      return {
        id: data.id,
        feed_id: data.feed_id,
        url: data.url,
        title: data.title ?? '',
        summary: data.summary ?? '',
        image_url: data.image_url,
        published_at: data.published_at,
        sort_at: data.sort_at,
        reader_ready: data.reader_ready ?? false,
        feed_title: data.feed_title ?? '',
        feed_image_url: data.feed_image_url,
        feed_kind: data.feed_kind,
        duration_s: data.duration_s,
        media_url: data.media_url,
      };
    },
    staleTime: Infinity,
  });
}
