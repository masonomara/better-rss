import { useMutation, useQuery } from '@tanstack/react-query';
import { track } from '../lib/analytics.ts';
import { asCollection, asSavedCards, type Collection, type ItemCard, type SavedCard } from '../lib/api.ts';
import { supabase } from '../lib/supabase.ts';

export type SavedList = 'bookmarks' | 'likes';
export type CollectionRef = { id: string; name: string; isNew: boolean };
export type SaveVars =
  | { list: 'likes'; card: ItemCard; on: boolean; at: string }
  | { list: 'bookmarks'; card: ItemCard; on: boolean; at: string; collection: CollectionRef | null };
export type SaveContext = { previous: SavedCard[] | undefined; previousCollections: Collection[] | undefined };

export const savedKey = (list: SavedList) => ['library', list] as const;
export const collectionsKey = ['library', 'collections'] as const;

async function fetchSaved(list: SavedList): Promise<SavedCard[]> {
  const { data, error } = await supabase.rpc('get_saved', { p_list: list });
  if (error) throw error;
  return asSavedCards(data);
}

export async function setSaved(vars: SaveVars): Promise<void> {
  if (vars.list === 'likes') {
    const { error } = vars.on
      ? await supabase
          .from('likes')
          .upsert(
            { item_id: vars.card.id, created_at: vars.at },
            { onConflict: 'user_id,item_id', ignoreDuplicates: true },
          )
      : await supabase.from('likes').delete().eq('item_id', vars.card.id);
    if (error) throw error;
    return;
  }
  if (!vars.on) {
    const { error } = await supabase.from('bookmarks').delete().eq('item_id', vars.card.id);
    if (error) throw error;
    return;
  }
  let collectionId = vars.collection?.id ?? null;
  if (vars.collection?.isNew) {
    const created = await supabase.rpc('ensure_collection', { p_id: vars.collection.id, p_name: vars.collection.name });
    if (created.error) throw created.error;
    collectionId = created.data;
  }
  const { error } = await supabase
    .from('bookmarks')
    .upsert(
      { item_id: vars.card.id, created_at: vars.at, collection_id: collectionId },
      { onConflict: 'user_id,item_id' },
    );
  if (error) throw error;
}

export const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.toLowerCase().localeCompare(b.name.toLowerCase());

async function fetchCollections(): Promise<Collection[]> {
  const { data, error } = await supabase.from('collections').select('id, name, icon, color');
  if (error) throw error;
  return data.map(asCollection).sort(byName);
}

const idsOf = (rows: SavedCard[]) => new Set(rows.map((row) => row.id));

export function useSaved(list: SavedList) {
  return useQuery({ queryKey: savedKey(list), queryFn: () => fetchSaved(list) });
}

export function useCollections() {
  return useQuery({ queryKey: collectionsKey, queryFn: fetchCollections });
}

export function useIsSaved(list: SavedList, itemId: number): boolean {
  const { data } = useQuery({ queryKey: savedKey(list), queryFn: () => fetchSaved(list), select: idsOf });
  return data?.has(itemId) ?? false;
}

export function useBookmarkPlace(itemId: number): string | null | undefined {
  const { data } = useQuery({
    queryKey: savedKey('bookmarks'),
    queryFn: () => fetchSaved('bookmarks'),
    select: (rows) => rows.find((row) => row.id === itemId),
  });
  return data === undefined ? undefined : data.collection_id;
}

export function useLikeToggle(card: ItemCard) {
  const mutation = useMutation<void, Error, SaveVars, SaveContext>({
    mutationKey: ['save'],
    scope: { id: `likes:${card.id}` },
  });
  return (on: boolean) => {
    track('save', { list: 'likes', on });
    mutation.mutate({ list: 'likes', card, on, at: new Date().toISOString() });
  };
}

export function useBookmarkAction(card: ItemCard) {
  const mutation = useMutation<void, Error, SaveVars, SaveContext>({
    mutationKey: ['save'],
    scope: { id: `bookmarks:${card.id}` },
  });
  return {
    save(collection: CollectionRef | null) {
      track('save', { list: 'bookmarks', on: true });
      mutation.mutate({ list: 'bookmarks', card, on: true, at: new Date().toISOString(), collection });
    },
    remove() {
      track('save', { list: 'bookmarks', on: false });
      mutation.mutate({ list: 'bookmarks', card, on: false, at: new Date().toISOString(), collection: null });
    },
  };
}
