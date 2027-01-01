import type { QueryClient } from '@tanstack/react-query';
import { asCollection, type Collection, type FollowedFeed, type SavedCard, type TagRow } from '../lib/api.ts';
import { isAhead } from '../lib/position.ts';
import { type FollowContext, type FollowVars, followsKey, setFollow } from './follows.ts';
import { byName, collectionsKey, type SaveContext, type SaveVars, savedKey, setSaved } from './library.ts';
import { removeOffline, saveOffline } from './offline.ts';
import { type Playbacks, type PlaybackVars, playbackKey, savePlayback } from './playback.ts';
import { type Positions, type PositionVars, positionsKey, savePosition } from './position.ts';
import { setFeedTag, type TagContext, type TagVars, tagsKey } from './tags.ts';

const retryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 8000);

export function registerMutations(queryClient: QueryClient): void {
  queryClient.setMutationDefaults(['position'], {
    retry: 3,
    retryDelay,
    mutationFn: (vars: PositionVars) => savePosition(vars),
    onMutate: ({ key, position, at }: PositionVars) => {
      queryClient.setQueryData<Positions>(positionsKey, (known = {}) =>
        isAhead(position, known[key]) ? { ...known, [key]: { ...position, read_at: at } } : known,
      );
    },
  });

  queryClient.setMutationDefaults(['playback'], {
    retry: 3,
    retryDelay,
    mutationFn: (vars: PlaybackVars) => savePlayback(vars),
    onMutate: ({ itemId, position, at }: PlaybackVars) => {
      queryClient.setQueryData<Playbacks>(playbackKey, (known = {}) => {
        const stored = known[itemId];
        return stored && stored.updated_at >= at
          ? known
          : { ...known, [itemId]: { position_s: Math.round(position), updated_at: at } };
      });
    },
  });

  queryClient.setMutationDefaults(['save'], {
    retry: 3,
    retryDelay,
    mutationFn: (vars: SaveVars) => setSaved(vars),
    onMutate: async (vars: SaveVars): Promise<SaveContext> => {
      const { list, card, on, at } = vars;
      await queryClient.cancelQueries({ queryKey: savedKey(list) });
      const previous = queryClient.getQueryData<SavedCard[]>(savedKey(list));
      const previousCollections = queryClient.getQueryData<Collection[]>(collectionsKey);
      const collection = vars.list === 'bookmarks' ? vars.collection : null;
      queryClient.setQueryData<SavedCard[]>(savedKey(list), (rows = []) => {
        const rest = rows.filter((row) => row.id !== card.id);
        return on ? [{ ...card, saved_at: at, collection_id: collection?.id ?? null }, ...rest] : rest;
      });
      if (collection?.isNew) {
        queryClient.setQueryData<Collection[]>(collectionsKey, (rows = []) =>
          [
            ...rows.filter((row) => row.id !== collection.id),
            asCollection({ id: collection.id, name: collection.name, icon: 'folder', color: 'grey' }),
          ].sort(byName),
        );
      }
      return { previous, previousCollections };
    },
    onError: (_error: Error, { list }: SaveVars, context: SaveContext | undefined) => {
      queryClient.setQueryData(savedKey(list), context?.previous);
      if (context?.previousCollections) queryClient.setQueryData(collectionsKey, context.previousCollections);
    },
    // biome-ignore lint/suspicious/noConfusingVoidType: matches setSaved's Promise<void>, which TanStack infers as TData.
    onSuccess: (_data: void, vars: SaveVars) => {
      if (vars.list !== 'bookmarks') return;
      if (vars.on) saveOffline(vars.card.id, vars.card.image_url);
      else removeOffline(vars.card.id);
    },
    // biome-ignore lint/suspicious/noConfusingVoidType: matches setSaved's Promise<void>, which TanStack infers as TData.
    onSettled: (_data: void, _error: Error | null, { list }: SaveVars) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: savedKey(list) }),
        queryClient.invalidateQueries({ queryKey: collectionsKey }),
      ]),
  });

  queryClient.setMutationDefaults(['tag'], {
    retry: 3,
    retryDelay,
    mutationFn: (vars: TagVars) => setFeedTag(vars),
    onMutate: async ({ feedId, tag, on }: TagVars): Promise<TagContext> => {
      await queryClient.cancelQueries({ queryKey: tagsKey });
      const previous = queryClient.getQueryData<TagRow[]>(tagsKey);
      queryClient.setQueryData<TagRow[]>(tagsKey, (rows = []) => {
        const exists = rows.some((row) => row.id === tag.id);
        const base = exists || !on ? rows : [...rows, { id: tag.id, name: tag.name, feed_ids: [] }];
        return base
          .map((row) =>
            row.id === tag.id
              ? {
                  ...row,
                  feed_ids: on
                    ? [...row.feed_ids.filter((id) => id !== feedId), feedId]
                    : row.feed_ids.filter((id) => id !== feedId),
                }
              : row,
          )
          .sort(byName);
      });
      return { previous };
    },
    onError: (_error: Error, _vars: TagVars, context: TagContext | undefined) => {
      queryClient.setQueryData(tagsKey, context?.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: tagsKey }),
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
          url: '',
          site_url: null,
          is_private: feed.is_private,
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
        queryClient.invalidateQueries({ queryKey: ['explore'], refetchType: 'none' }),
        queryClient.invalidateQueries({ queryKey: ['search'] }),
        queryClient.invalidateQueries({ queryKey: tagsKey }),
      ]),
  });
}
