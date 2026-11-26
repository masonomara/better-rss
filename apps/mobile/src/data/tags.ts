import { asTagRows, type TagRow } from '@better-rss/core/api.ts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase.ts';

export type TagRef = { id: string; name: string; isNew: boolean };
export type TagVars = { feedId: string; tag: TagRef; on: boolean };
export type TagContext = { previous: TagRow[] | undefined };

export const tagsKey = ['library', 'tags'] as const;

export async function fetchTags(): Promise<TagRow[]> {
  const { data, error } = await supabase.rpc('get_tags');
  if (error) throw error;
  return asTagRows(data);
}

export async function setFeedTag({ feedId, tag, on }: TagVars): Promise<void> {
  if (!on) {
    const { error } = await supabase.from('feed_tags').delete().eq('feed_id', feedId).eq('tag_id', tag.id);
    if (error) throw error;
    return;
  }
  let tagId = tag.id;
  if (tag.isNew) {
    const created = await supabase.rpc('ensure_tag', { p_id: tag.id, p_name: tag.name });
    if (created.error) throw created.error;
    tagId = created.data;
  }
  const { error } = await supabase
    .from('feed_tags')
    .upsert({ feed_id: feedId, tag_id: tagId }, { onConflict: 'user_id,feed_id,tag_id', ignoreDuplicates: true });
  if (error) throw error;
}

export function useTags() {
  return useQuery({ queryKey: tagsKey, queryFn: fetchTags });
}

export function useFeedTagToggle(feedId: string) {
  const mutation = useMutation<void, Error, TagVars, TagContext>({ mutationKey: ['tag'], scope: { id: `tag:${feedId}` } });
  return (tag: TagRef, on: boolean) => mutation.mutate({ feedId, tag, on });
}
