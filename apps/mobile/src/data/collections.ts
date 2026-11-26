import { useQueryClient } from '@tanstack/react-query';
import { newId } from '../lib/ids.ts';
import { supabase } from '../lib/supabase.ts';
import { collectionsKey, savedKey } from './library.ts';

export function useCollectionActions() {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: collectionsKey }),
      queryClient.invalidateQueries({ queryKey: savedKey('bookmarks') }),
    ]);
  return {
    async create(name: string): Promise<void> {
      const { error } = await supabase.rpc('ensure_collection', { p_id: newId(), p_name: name });
      if (error) throw error;
      await refresh();
    },
    async rename(id: string, name: string): Promise<void> {
      const { error } = await supabase.from('collections').update({ name: name.trim() }).eq('id', id);
      if (error) throw error;
      await refresh();
    },
    async remove(id: string): Promise<void> {
      const { error } = await supabase.from('collections').delete().eq('id', id);
      if (error) throw error;
      await refresh();
    },
  };
}
