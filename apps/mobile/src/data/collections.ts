import { useQueryClient } from '@tanstack/react-query';
import type { CollectionColor, CollectionIcon } from '../lib/api.ts';
import { newId } from '../lib/random.ts';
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
    async update(id: string, patch: { name: string; icon: CollectionIcon; color: CollectionColor }): Promise<void> {
      const { error } = await supabase
        .from('collections')
        .update({ name: patch.name.trim(), icon: patch.icon, color: patch.color })
        .eq('id', id);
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
