import { asItemCards, type ItemCard } from '@better-rss/core/api.ts';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { supabase } from '../lib/supabase.ts';

export const PAGE_SIZE = 50;
type Cursor = { sortAt: string; id: number } | null;

async function fetchPage(cursor: Cursor): Promise<ItemCard[]> {
  const { data, error } = await supabase.rpc('get_timeline', {
    p_before_sort_at: cursor?.sortAt,
    p_before_id: cursor?.id,
    p_limit: PAGE_SIZE,
  });
  if (error) throw error;
  return asItemCards(data);
}

export function useTimeline() {
  return useInfiniteQuery<ItemCard[], Error, InfiniteData<ItemCard[], Cursor>, ['timeline'], Cursor>({
    queryKey: ['timeline'],
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: null,
    getNextPageParam: (last) => {
      const tail = last.at(-1);
      return tail && last.length === PAGE_SIZE ? { sortAt: tail.sort_at, id: tail.id } : undefined;
    },
    maxPages: 4,
  });
}
