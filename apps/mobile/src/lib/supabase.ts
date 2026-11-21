import 'react-native-get-random-values';
import 'react-native-url-polyfill/auto';
import type { Database } from '@better-rss/core/database.types.ts';
import { createClient } from '@supabase/supabase-js';
import { createMMKV } from 'react-native-mmkv';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.ts';

const storage = createMMKV({ id: 'auth' });

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: {
      getItem: (key: string) => storage.getString(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => {
        storage.remove(key);
      },
    },
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

export async function ensureGuest(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session.user.id;
  const created = await supabase.auth.signInAnonymously();
  if (created.error || !created.data.user) throw created.error ?? new Error('anonymous sign-in returned no user');
  return created.data.user.id;
}
