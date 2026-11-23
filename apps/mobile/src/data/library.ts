import { asSavedCards, type ItemCard, type SavedCard } from '@better-rss/core/api.ts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { track } from '../lib/analytics.ts';
import { supabase } from '../lib/supabase.ts';

export type SavedList = 'bookmarks' | 'favorites';
export type SaveVars = { list: SavedList; card: ItemCard; on: boolean; at: string };
export type SaveContext = { previous: SavedCard[] | undefined };

export const savedKey = (list: SavedList) => ['library', list] as const;

export async function fetchSaved(list: SavedList): Promise<SavedCard[]> {
  const { data, error } = await supabase.rpc('get_saved', { p_list: list });
  if (error) throw error;
  return asSavedCards(data);
}

export async function setSaved({ list, card, on, at }: SaveVars): Promise<void> {
  const row = { item_id: card.id, created_at: at };
  const options = { onConflict: 'user_id,item_id', ignoreDuplicates: true };
  const { error } =
    list === 'bookmarks'
      ? on
        ? await supabase.from('bookmarks').upsert(row, options)
        : await supabase.from('bookmarks').delete().eq('item_id', card.id)
      : on
        ? await supabase.from('favorites').upsert(row, options)
        : await supabase.from('favorites').delete().eq('item_id', card.id);
  if (error) throw error;
}

const idsOf = (rows: SavedCard[]) => new Set(rows.map((row) => row.id));

export function useSaved(list: SavedList) {
  return useQuery({ queryKey: savedKey(list), queryFn: () => fetchSaved(list) });
}

export function useIsSaved(list: SavedList, itemId: number): boolean {
  const { data } = useQuery({ queryKey: savedKey(list), queryFn: () => fetchSaved(list), select: idsOf });
  return data?.has(itemId) ?? false;
}

export function useSaveToggle(list: SavedList, card: ItemCard) {
  const mutation = useMutation<void, Error, SaveVars, SaveContext>({
    mutationKey: ['save'],
    scope: { id: `${list}:${card.id}` },
  });
  return (on: boolean) => {
    track('save', { list, on });
    mutation.mutate({ list, card, on, at: new Date().toISOString() });
  };
}
