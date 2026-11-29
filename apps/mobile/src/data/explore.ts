import { asFeedCards, asTopics, type FeedCard } from '@better-rss/core/api.ts';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase.ts';

export const ROW_SIZE = 10;
const PAGE = 30;
const RANDOM_PAGE = 50;

export type FeedListKind = 'popular' | 'random';

export function usePopularRow() {
  return useQuery({
    queryKey: ['explore', 'popular', 'row'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('explore_popular', { p_limit: ROW_SIZE });
      if (error) throw error;
      return asFeedCards(data);
    },
  });
}

export function useRandomRow() {
  return useQuery({
    queryKey: ['explore', 'random', 'row'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('explore_random', { p_limit: ROW_SIZE });
      if (error) throw error;
      return asFeedCards(data);
    },
  });
}

export function useTopics() {
  return useQuery({
    queryKey: ['explore', 'topics'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('explore_topics');
      if (error) throw error;
      return asTopics(data);
    },
  });
}

export function useFeedList(kind: FeedListKind) {
  return useInfiniteQuery<FeedCard[], Error, FeedCard[], ['explore', FeedListKind, 'list'], number>({
    queryKey: ['explore', kind, 'list'],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } =
        kind === 'popular'
          ? await supabase.rpc('explore_popular', { p_limit: PAGE, p_offset: pageParam })
          : await supabase.rpc('explore_random', { p_limit: RANDOM_PAGE });
      if (error) throw error;
      return asFeedCards(data);
    },
    getNextPageParam: (last, pages) => (kind === 'popular' && last.length === PAGE ? pages.length * PAGE : undefined),
    select: (data) => data.pages.flat(),
  });
}

export function useTopicFeeds(topicId: string) {
  return useInfiniteQuery<FeedCard[], Error, FeedCard[], ['explore', 'topic', string], number>({
    queryKey: ['explore', 'topic', topicId],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.rpc('topic_feeds', { p_topic_id: topicId, p_limit: PAGE, p_offset: pageParam });
      if (error) throw error;
      return asFeedCards(data);
    },
    getNextPageParam: (last, pages) => (last.length === PAGE ? pages.length * PAGE : undefined),
    select: (data) => data.pages.flat(),
  });
}

export function useInlineSuggestions(enabled: boolean) {
  return useQuery({
    queryKey: ['explore', 'inline'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('inline_suggestions', { p_limit: 3 });
      if (error) throw error;
      return asFeedCards(data);
    },
  });
}
