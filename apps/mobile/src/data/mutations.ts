import type { FollowedFeed, SavedCard } from '@better-rss/core/api.ts';
import type { QueryClient } from '@tanstack/react-query';
import { followsKey, setFollow, type FollowContext, type FollowVars } from './follows.ts';
import { savedKey, setSaved, type SaveContext, type SaveVars } from './library.ts';

const retryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 8000);

export function registerMutations(queryClient: QueryClient): void {
  queryClient.setMutationDefaults(['save'], {
    retry: 3,
    retryDelay,
    mutationFn: (vars: SaveVars) => setSaved(vars),
    onMutate: async ({ list, card, on, at }: SaveVars): Promise<SaveContext> => {
      await queryClient.cancelQueries({ queryKey: savedKey(list) });
      const previous = queryClient.getQueryData<SavedCard[]>(savedKey(list));
      queryClient.setQueryData<SavedCard[]>(savedKey(list), (rows = []) => {
        const rest = rows.filter((row) => row.id !== card.id);
        return on ? [{ ...card, saved_at: at, collection_id: null }, ...rest] : rest;
      });
      return { previous };
    },
    onError: (_error: Error, { list }: SaveVars, context: SaveContext | undefined) => {
      queryClient.setQueryData(savedKey(list), context?.previous);
    },
    onSettled: (_data: void, _error: Error | null, { list }: SaveVars) =>
      queryClient.invalidateQueries({ queryKey: savedKey(list) }),
  });

  queryClient.setMutationDefaults(['follow'], {
    retry: 3,
    retryDelay,
    mutationFn: (vars: FollowVars) => setFollow(vars),
    onMutate: async ({ feed, on, at }: FollowVars): Promise<FollowContext> => {
      await queryClient.cancelQueries({ queryKey: followsKey });
      const previous = queryClient.getQueryData<FollowedFeed[]>(followsKey);
      queryClient.setQueryData<FollowedFeed[]>(followsKey, (rows = []) => {
        const rest = rows.filter((row) => row.id !== feed.id);
        const added: FollowedFeed = {
          id: feed.id,
          title: feed.title,
          section: feed.section,
          image_url: feed.image_url,
          kind: feed.kind,
          health: 'ok',
          followed_at: at,
        };
        return on ? [...rest, added].sort((a, b) => a.title.localeCompare(b.title)) : rest;
      });
      return { previous };
    },
    onError: (_error: Error, _vars: FollowVars, context: FollowContext | undefined) => {
      queryClient.setQueryData(followsKey, context?.previous);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: followsKey }),
        queryClient.invalidateQueries({ queryKey: ['timeline'] }),
        queryClient.invalidateQueries({ queryKey: ['explore'] }),
        queryClient.invalidateQueries({ queryKey: ['search'] }),
      ]),
  });
}
