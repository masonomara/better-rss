import './random.ts'; // installs crypto.getRandomValues; auth-js falls back to Math.random for PKCE without it
import 'react-native-url-polyfill/auto';
import type { Database } from '@better-rss/server/database.types.ts';
import { createClient } from '@supabase/supabase-js';
import { createMMKV } from 'react-native-mmkv';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.ts';

const storage = createMMKV({ id: 'auth' });

const AUTH_PREFIX = `${SUPABASE_URL}/auth/v1/`;
const KEY_AS_BEARER = `Bearer ${SUPABASE_ANON_KEY}`;

const userOnlyFetch: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const bearer = new Headers(init?.headers).get('Authorization');
  if (!url.startsWith(AUTH_PREFIX) && (bearer === null || bearer === KEY_AS_BEARER)) {
    return Promise.reject(new TypeError('No user session'));
  }
  return fetch(input, init);
};

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: { fetch: userOnlyFetch },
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
