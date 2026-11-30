import { asItemCards, type ItemCard } from '@better-rss/core/api.ts';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { supabase } from '../lib/supabase.ts';

export const PAGE_SIZE = 50;
export type Cursor = { sortAt: string; id: number } | null;

export function nextCursor(last: readonly ItemCard[]): Cursor | undefined {
  const tail = last.at(-1);
  return tail && last.length === PAGE_SIZE ? { sortAt: tail.sort_at, id: tail.id } : undefined;
}

async function fetchPage(cursor: Cursor, tagId: string | null): Promise<ItemCard[]> {
  const { data, error } = await supabase.rpc('get_timeline', {
    p_before_sort_at: cursor?.sortAt,
    p_before_id: cursor?.id,
    p_limit: PAGE_SIZE,
    p_tag_id: tagId ?? undefined,
  });
  if (error) throw error;
  return asItemCards(data);
}

export function useTimeline(tagId: string | null = null) {
  return useInfiniteQuery<ItemCard[], Error, InfiniteData<ItemCard[], Cursor>, ['timeline', string], Cursor>({
    queryKey: ['timeline', tagId ?? 'all'],
    queryFn: ({ pageParam }) => fetchPage(pageParam, tagId),
    initialPageParam: null,
    getNextPageParam: nextCursor,
    maxPages: 4,
  });
}
