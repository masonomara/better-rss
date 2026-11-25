import type { QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import { identify, track } from './analytics.ts';
import { supabase } from './supabase.ts';

const storage = createMMKV({ id: 'session' });

let creatingGuest: Promise<unknown> | null = null;

function startGuest(): void {
  creatingGuest ??= supabase.auth.signInAnonymously().finally(() => {
    creatingGuest = null;
  });
}

export function startSession(queryClient: QueryClient): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (event === 'SIGNED_OUT') {
        track('session_lost', {});
        startGuest();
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

  supabase.auth.getSession().then(({ data: current, error }) => {
    if (!current.session && !error) startGuest();
  });

  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });

  return () => {
    data.subscription.unsubscribe();
    appState.remove();
  };
}
