import type { AddFeedRequest } from '@better-rss/server/api.ts';
import { useQuery } from '@tanstack/react-query';
import { track } from '../lib/analytics.ts';
import type { AddFeedResponse } from '../lib/api.ts';
import { whenSignedIn } from '../lib/session.ts';
import { supabase } from '../lib/supabase.ts';
import { normalizeUrl } from '../lib/url.ts';

const FRESH_MS = 15 * 60 * 1000;

async function addFeed(url: string, isPrivate: boolean): Promise<AddFeedResponse> {
  const { data, error } = await supabase.functions.invoke<AddFeedResponse>('api/add-feed', {
    body: { url, private: isPrivate } satisfies AddFeedRequest,
  });
  if (error || !data) throw error ?? new Error('add-feed returned nothing');
  return data;
}

export type DiscoverRequest = { url: string; isPrivate: boolean };

export function useDiscover(request: DiscoverRequest | null) {
  const input = request?.url ?? '';
  const isPrivate = request?.isPrivate ?? false;
  const url = input ? normalizeUrl(input) : null;
  return useQuery({
    queryKey: ['discover', url, isPrivate],
    enabled: request !== null && url !== null,
    networkMode: 'online',
    retry: false,
    staleTime: (query) => (query.state.data?.result === 'error' ? 0 : FRESH_MS),
    queryFn: async () => {
      await whenSignedIn();
      try {
        const response = await addFeed(input, isPrivate);
        track('add_feed_attempt', {
          input_kind: response.result === 'error' ? 'invalid' : response.input_kind,
          result: response.result,
        });
        return response;
      } catch (error) {
        track('add_feed_attempt', { input_kind: 'invalid', result: 'error' });
        throw error;
      }
    },
  });
}
