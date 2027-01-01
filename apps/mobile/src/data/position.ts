import { useFocusEffect } from '@react-navigation/native';
import type { FlashListRef, ViewToken } from '@shopify/flash-list';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { type NewCount, track } from '../lib/analytics.ts';
import { RESTORE_POSITION } from '../lib/config.ts';
import { isAhead, markerIndex, newestOf, type Position } from '../lib/position.ts';
import { supabase } from '../lib/supabase.ts';
import { markerRowIndex, type Row } from './rows.ts';

export type TimelineKey = 'feed' | `tag:${string}` | `page:${string}`;
export type SavedPosition = Position & { read_at: string };
export type PositionVars = { key: TimelineKey; position: Position; at: string };

export const positionsKey = ['library', 'positions'] as const;

export type Positions = Record<string, SavedPosition>;

function usePositions() {
  return useQuery({
    queryKey: positionsKey,
    queryFn: async (): Promise<Positions> => {
      const { data, error } = await supabase
        .from('reading_state')
        .select('timeline, top_sort_at, top_item_id, updated_at');
      if (error) throw error;
      return Object.fromEntries(
        data.map((row) => [row.timeline, { sort_at: row.top_sort_at, id: row.top_item_id, read_at: row.updated_at }]),
      );
    },
  });
}

export async function savePosition({ key, position }: PositionVars): Promise<void> {
  const { error } = await supabase.rpc('set_reading_position', {
    p_timeline: key,
    p_sort_at: position.sort_at,
    p_item_id: position.id,
  });
  if (error) throw error;
}

function newCountBucket(count: number): NewCount {
  if (count === 0) return '0';
  if (count <= 10) return '1-10';
  if (count <= 50) return '11-50';
  if (count <= 200) return '51-200';
  return '200+';
}

type Viewable = { viewableItems: ViewToken<Row>[] };

export function useLeftOff(key: TimelineKey, items: readonly Position[]) {
  const queryClient = useQueryClient();
  const positions = usePositions();
  const mutation = useMutation<void, Error, PositionVars>({ mutationKey: ['position'] });
  const [snapshot, setSnapshot] = useState<SavedPosition | null | undefined>(undefined);
  const newest = useRef<Position | null>(null);

  useEffect(() => {
    if (snapshot === undefined && positions.isSuccess) setSnapshot(positions.data[key] ?? null);
  }, [snapshot, positions.isSuccess, positions.data, key]);

  const marker = useMemo(() => markerIndex(items, snapshot ?? null), [items, snapshot]);

  const flush = useCallback(() => {
    const seen = newest.current;
    if (!seen) return;
    const known = queryClient.getQueryData<Positions>(positionsKey)?.[key];
    if (isAhead(seen, known))
      mutation.mutate({ key, position: { sort_at: seen.sort_at, id: seen.id }, at: new Date().toISOString() });
  }, [queryClient, key, mutation]);

  const latestFlush = useRef(flush);
  latestFlush.current = flush;

  useFocusEffect(useCallback(() => () => latestFlush.current(), []));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') latestFlush.current();
    });
    return () => subscription.remove();
  }, []);

  const onViewableItemsChanged = useCallback(({ viewableItems }: Viewable) => {
    const top = newestOf(viewableItems.flatMap((token) => (token.item.type === 'item' ? [token.item.card] : [])));
    if (top && (!newest.current || isAhead(top, newest.current))) newest.current = top;
  }, []);

  return { marker, readAt: snapshot?.read_at ?? null, ready: snapshot !== undefined, onViewableItemsChanged };
}

export function useRestorePosition(
  listRef: RefObject<FlashListRef<Row> | null>,
  ready: boolean,
  marker: number | null,
  rows: readonly Row[],
): void {
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !ready) return;
    restored.current = true;
    track('position_restore', { new_count: newCountBucket(marker ?? 0) });
    const index = markerRowIndex(rows);
    if (RESTORE_POSITION && index > 0) listRef.current?.scrollToIndex({ index, viewPosition: 0, animated: false });
  }, [listRef, ready, marker, rows]);
}
