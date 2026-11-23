import type { QueryClient } from '@tanstack/react-query';
import { createMMKV } from 'react-native-mmkv';
import { identify, track } from './analytics.ts';
import { supabase } from './supabase.ts';

const storage = createMMKV({ id: 'session' });

export function startSession(queryClient: QueryClient): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (event === 'SIGNED_OUT') {
        supabase.auth.signInAnonymously();
        return;
      }
      const userId = session?.user.id;
      if (!userId || userId === storage.getString('user_id')) return;
      const isNewGuest = storage.getString('user_id') === undefined && session.user.is_anonymous === true;
      storage.set('user_id', userId);
      queryClient.resetQueries();
      identify(userId);
      if (isNewGuest) track('guest_start', {});
    }, 0);
  });
  supabase.auth.getSession().then(({ data: current }) => {
    if (!current.session) supabase.auth.signInAnonymously();
  });
  return () => data.subscription.unsubscribe();
}
