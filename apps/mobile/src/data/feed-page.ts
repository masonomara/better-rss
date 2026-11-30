import { asFeedPage, asItemCards, type ItemCard } from '@better-rss/core/api.ts';
import { useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query';
import { supabase } from '../lib/supabase.ts';
import { nextCursor, PAGE_SIZE, type Cursor } from './timeline.ts';

export function useFeed(feedId: string) {
  return useQuery({
    queryKey: ['feed', feedId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_feed', { p_feed_id: feedId }).maybeSingle();
      if (error) throw error;
      return data ? asFeedPage(data) : null;
    },
  });
}

export function useFeedItems(feedId: string) {
  return useInfiniteQuery<ItemCard[], Error, InfiniteData<ItemCard[], Cursor>, ['feed-items', string], Cursor>({
    queryKey: ['feed-items', feedId],
    initialPageParam: null,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.rpc('get_feed_items', {
        p_feed_id: feedId,
        p_before_sort_at: pageParam?.sortAt,
        p_before_id: pageParam?.id,
        p_limit: PAGE_SIZE,
      });
      if (error) throw error;
      return asItemCards(data);
    },
    getNextPageParam: nextCursor,
    maxPages: 4,
  });
}
