import { useMutation, useQuery } from '@tanstack/react-query';
import { type FollowSource, track } from '../lib/analytics.ts';
import { asFollowedFeeds, type FeedCard, type FollowedFeed } from '../lib/api.ts';
import { supabase } from '../lib/supabase.ts';

export type FollowVars = { feed: FeedCard; on: boolean; at: string };
export type FollowContext = { previous: FollowedFeed[] | undefined };

export const followsKey = ['library', 'follows'] as const;

async function fetchFollows(): Promise<FollowedFeed[]> {
  const { data, error } = await supabase.rpc('get_follows');
  if (error) throw error;
  return asFollowedFeeds(data);
}

export async function setFollow({ feed, on, at }: FollowVars): Promise<void> {
  const { error } = on
    ? await supabase
        .from('follows')
        .upsert({ feed_id: feed.id, created_at: at }, { onConflict: 'user_id,feed_id', ignoreDuplicates: true })
    : await supabase.from('follows').delete().eq('feed_id', feed.id);
  if (error) throw error;
}

const idsOf = (rows: FollowedFeed[]) => new Set(rows.map((row) => row.id));

const followsQuery = { queryKey: followsKey, queryFn: fetchFollows };

export function useFollows() {
  return useQuery(followsQuery);
}

export function useIsFollowing(feedId: string): boolean {
  const { data } = useQuery({ ...followsQuery, select: idsOf });
  return data?.has(feedId) ?? false;
}

export function useFollowToggle(feed: FeedCard, source: FollowSource | 'follows') {
  const mutation = useMutation<void, Error, FollowVars, FollowContext>({
    mutationKey: ['follow'],
    scope: { id: `follow:${feed.id}` },
  });
  return (on: boolean) => {
    if (!on) track('unfollow', { source });
    else if (source !== 'follows') track('follow', { source });
    mutation.mutate({ feed, on, at: new Date().toISOString() });
  };
}
