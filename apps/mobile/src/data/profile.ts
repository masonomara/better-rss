import { useQuery } from '@tanstack/react-query';
import { useUser } from '../lib/session.ts';
import { supabase } from '../lib/supabase.ts';

export const profileKey = ['profile'] as const;

export function useProfile() {
  const user = useUser();
  return useQuery({
    queryKey: [...profileKey, user?.id],
    enabled: user !== null && user.is_anonymous !== true,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('username, nickname').maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}
