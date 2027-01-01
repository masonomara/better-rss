import { asItemCards, type ItemCard } from '../lib/api.ts';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { usePrefs } from '../lib/prefs.ts';
import { supabase } from '../lib/supabase.ts';

export const PAGE_SIZE = 50;
export type Cursor = { sortAt: string; id: number } | null;

export function nextCursor(last: readonly ItemCard[]): Cursor | undefined {
  const tail = last.at(-1);
  return tail && last.length === PAGE_SIZE ? { sortAt: tail.sort_at, id: tail.id } : undefined;
}

async function fetchPage(cursor: Cursor, tagId: string | null, shorts: boolean): Promise<ItemCard[]> {
  const { data, error } = await supabase.rpc('get_timeline', {
    p_before_sort_at: cursor?.sortAt,
    p_before_id: cursor?.id,
    p_limit: PAGE_SIZE,
    p_tag_id: tagId ?? undefined,
    p_shorts: shorts,
  });
  if (error) throw error;
  return asItemCards(data);
}

// The Shorts flag is in the key, so turning it on or off switches between two cached timelines.
export function useTimeline(tagId: string | null = null) {
  const shorts = usePrefs().show_shorts;
  return useInfiniteQuery<ItemCard[], Error, InfiniteData<ItemCard[], Cursor>, ['timeline', string, boolean], Cursor>({
    queryKey: ['timeline', tagId ?? 'all', shorts],
    queryFn: ({ pageParam }) => fetchPage(pageParam, tagId, shorts),
    initialPageParam: null,
    getNextPageParam: nextCursor,
    maxPages: 4,
  });
}
