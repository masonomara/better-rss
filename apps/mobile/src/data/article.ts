import { useQuery } from '@tanstack/react-query';
import type { ArticleResponse } from '../lib/api.ts';
import { fetchArticle, type OfflineArticle, readOffline } from './offline.ts';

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
