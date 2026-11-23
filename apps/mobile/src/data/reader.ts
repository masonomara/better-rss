import { asReaderItem, type ReaderItem } from '@better-rss/core/api.ts';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase.ts';

async function fetchReader(itemId: number): Promise<ReaderItem | null> {
  const { data, error } = await supabase.rpc('get_reader', { p_item_id: itemId }).maybeSingle();
  if (error) throw error;
  return data ? asReaderItem(data) : null;
}

export function useReader(itemId: number) {
  return useQuery({ queryKey: ['reader', itemId], queryFn: () => fetchReader(itemId) });
}
