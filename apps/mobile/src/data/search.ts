import { asFeedCards, asTopics } from '@better-rss/core/api.ts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase.ts';

const MIN_QUERY = 2;

export function useSearch(query: string) {
  const enabled = query.length >= MIN_QUERY;
  const feeds = useQuery({
    queryKey: ['search', 'feeds', query],
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('search_feeds', { p_query: query });
      if (error) throw error;
      return asFeedCards(data);
    },
  });
  const topics = useQuery({
    queryKey: ['search', 'topics', query],
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('search_topics', { p_query: query });
      if (error) throw error;
      return asTopics(data);
    },
  });
  return { feeds, topics };
}
