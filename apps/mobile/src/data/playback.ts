import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { watchPlayback } from '../lib/player.ts';
import { supabase } from '../lib/supabase.ts';

type SavedPlayback = { position_s: number; updated_at: string };
export type Playbacks = Record<number, SavedPlayback>;
export type PlaybackVars = { itemId: number; position: number; at: string };

export const playbackKey = ['library', 'playback'] as const;

export function usePlayback() {
  return useQuery({
    queryKey: playbackKey,
    queryFn: async (): Promise<Playbacks> => {
      const { data, error } = await supabase
        .from('playback_state')
        .select('item_id, position_s, updated_at')
        .order('updated_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      return Object.fromEntries(
        data.map((row) => [row.item_id, { position_s: row.position_s, updated_at: row.updated_at }]),
      );
    },
  });
}

export async function savePlayback({ itemId, position, at }: PlaybackVars): Promise<void> {
  const { error } = await supabase.rpc('set_playback', {
    p_item_id: itemId,
    p_position_s: Math.round(position),
    p_at: at,
  });
  if (error) throw error;
}

/** Saves the current episode's position on pause, seek, end, every 15 s of play, and on backgrounding. */
export function usePlaybackSync(): void {
  const mutation = useMutation<void, Error, PlaybackVars>({ mutationKey: ['playback'] });
  const mutate = useRef(mutation.mutate);
  mutate.current = mutation.mutate;

  useEffect(() => {
    const watch = watchPlayback((itemId, position) =>
      mutate.current({ itemId, position, at: new Date().toISOString() }),
    );
    const appState = AppState.addEventListener('change', (next) => {
      if (next !== 'active') watch.flush();
    });
    return () => {
      watch.stop();
      appState.remove();
    };
  }, []);
}
