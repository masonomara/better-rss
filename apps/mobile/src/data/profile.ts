import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useUser } from '../lib/session.ts';
import { supabase } from '../lib/supabase.ts';

export const profileKey = ['profile'] as const;

export type Profile = {
  preferred_name: string | null;
  avatar_data: string | null;
};

export function useProfile() {
  const user = useUser();
  return useQuery({
    queryKey: [...profileKey, user?.id],
    enabled: user !== null && user.is_anonymous !== true,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase.from('profiles').select('preferred_name, avatar_data').maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useSaveProfile() {
  const user = useUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Profile): Promise<Profile> => {
      if (!user || user.is_anonymous === true) throw new Error('Sign in to edit profile.');
      const trimmed = input.preferred_name?.trim() ?? '';
      const next: Profile = {
        preferred_name: trimmed ? trimmed : null,
        avatar_data: input.avatar_data,
      };
      const { error } = await supabase.from('profiles').upsert(
        {
          user_id: user.id,
          preferred_name: next.preferred_name,
          avatar_data: next.avatar_data,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      );
      if (error) throw error;
      return next;
    },
    onSuccess: (next) => {
      if (user) queryClient.setQueryData([...profileKey, user.id], next);
      queryClient.invalidateQueries({ queryKey: profileKey });
    },
  });
}
