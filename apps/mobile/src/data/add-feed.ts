import type { AddFeedResponse } from '@better-rss/core/api.ts';
import { useMutation } from '@tanstack/react-query';
import { track } from '../lib/analytics.ts';
import { supabase } from '../lib/supabase.ts';

async function addFeed(url: string): Promise<AddFeedResponse> {
  const { data, error } = await supabase.functions.invoke<AddFeedResponse>('add-feed', { body: { url } });
  if (error || !data) throw error ?? new Error('add-feed returned nothing');
  return data;
}

export function useAddFeed() {
  return useMutation({
    mutationFn: addFeed,
    networkMode: 'online',
    onSuccess: (response) =>
      track('add_feed_attempt', {
        input_kind: response.result === 'error' ? 'invalid' : response.input_kind,
        result: response.result,
      }),
    onError: () => track('add_feed_attempt', { input_kind: 'invalid', result: 'error' }),
  });
}
