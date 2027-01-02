import { useQuery } from '@tanstack/react-query';
import { type ArticleResponse, asReaderItem, type ReaderItem } from '../lib/api.ts';
import { supabase } from '../lib/supabase.ts';
import { fetchArticle, type OfflineArticle, readOffline } from './offline.ts';

async function fetchReader(itemId: number): Promise<ReaderItem | null> {
  const { data, error } = await supabase.rpc('get_reader', { p_item_id: itemId }).maybeSingle();
  if (error) throw error;
  return data ? asReaderItem(data) : null;
}

export function useReader(itemId: number) {
  return useQuery({ queryKey: ['reader', itemId], queryFn: () => fetchReader(itemId) });
}

export type Article = (ArticleResponse & { offline: false }) | (OfflineArticle & { offline: true; score: null });

async function loadArticle(itemId: number): Promise<Article> {
  const local = readOffline(itemId);
  if (local) return { ...local, offline: true, score: null };
  return { ...(await fetchArticle(itemId)), offline: false };
}

export function useArticle(itemId: number) {
  return useQuery({
    queryKey: ['reader', 'article', itemId],
    queryFn: () => loadArticle(itemId),
    staleTime: Infinity,
    retry: 1,
  });
}
