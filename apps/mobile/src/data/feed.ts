import { type InfiniteData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { asFeedPage, asItemCards, type ItemCard } from '../lib/api.ts';
import { usePrefs } from '../lib/prefs.ts';
import { supabase } from '../lib/supabase.ts';
import { type Cursor, nextCursor, PAGE_SIZE } from './timeline.ts';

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
  const shorts = usePrefs().show_shorts;
  return useInfiniteQuery<ItemCard[], Error, InfiniteData<ItemCard[], Cursor>, ['feed-items', string, boolean], Cursor>(
    {
      queryKey: ['feed-items', feedId, shorts],
      initialPageParam: null,
      queryFn: async ({ pageParam }) => {
        const { data, error } = await supabase.rpc('get_feed_items', {
          p_feed_id: feedId,
          p_before_sort_at: pageParam?.sortAt,
          p_before_id: pageParam?.id,
          p_limit: PAGE_SIZE,
          p_shorts: shorts,
        });
        if (error) throw error;
        return asItemCards(data);
      },
      getNextPageParam: nextCursor,
      maxPages: 4,
    },
  );
}
