import type { AddFeedResponse } from '@better-rss/core/api.ts';
import { normalizeUrl } from '@better-rss/core/url.ts';
import { useQuery } from '@tanstack/react-query';
import { track } from '../lib/analytics.ts';
import { whenSignedIn } from '../lib/session.ts';
import { supabase } from '../lib/supabase.ts';

const FRESH_MS = 15 * 60 * 1000;

async function addFeed(url: string): Promise<AddFeedResponse> {
  const { data, error } = await supabase.functions.invoke<AddFeedResponse>('api/add-feed', { body: { url } });
  if (error || !data) throw error ?? new Error('add-feed returned nothing');
  return data;
}

export function useDiscover(input: string) {
  const url = input ? normalizeUrl(input) : null;
  return useQuery({
    queryKey: ['discover', url],
    enabled: url !== null,
    networkMode: 'online',
    retry: false,
    staleTime: (query) => (query.state.data?.result === 'error' ? 0 : FRESH_MS),
    queryFn: async () => {
      await whenSignedIn();
      try {
        const response = await addFeed(input);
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
