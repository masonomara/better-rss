/** Stands in for everything session.ts imports that needs a device or a network. Import before session.ts. */
import { registerHooks } from 'node:module';
import type { AuthError, User } from '@supabase/supabase-js';

type Session = { user: User };
type Result = { data?: unknown; error: { code?: string; message?: string } | null };

export const calls: string[] = [];
export const stores = new Map<string, Map<string, string>>();

export const state = {
  session: null as Session | null,
  sessionError: null as AuthError | null,
  rpc: {} as Record<string, Result[]>,
  signInError: null as AuthError | null,
  linkError: null as AuthError | null,
  listener: null as ((event: string, session: Session | null) => void) | null,
};

export function reset(): void {
  calls.length = 0;
  for (const store of stores.values()) store.clear();
  Object.assign(state, { session: null, sessionError: null, rpc: {}, signInError: null, linkError: null });
}

export const user = (id: string, anonymous: boolean): Session => ({
  user: { id, is_anonymous: anonymous, created_at: new Date().toISOString() } as User,
});

const signIn = (name: string) => async () => {
  calls.push(name);
  if (!state.signInError) state.session = user('account', false);
  return { error: state.signInError };
};

const supabase = {
  auth: {
    getSession: async () => ({ data: { session: state.session }, error: state.sessionError }),
    onAuthStateChange: (listener: typeof state.listener) => {
      state.listener = listener;
      return { data: { subscription: { unsubscribe: () => {} } } };
    },
    signInAnonymously: async () => {
      calls.push('signInAnonymously');
    },
    verifyOtp: signIn('verifyOtp'),
    signInWithIdToken: signIn('signInWithIdToken'),
    linkIdentity: async () => ({ error: state.linkError }),
    refreshSession: async () => {},
    getUser: async () => ({ data: { user: null } }),
  },
  rpc: async (name: string, args?: { p_token: string }) => {
    calls.push(args ? `${name} ${args.p_token}` : name);
    return state.rpc[name]?.shift() ?? { data: 'token-1', error: null };
  },
};

const record = (name: string) => () => {
  calls.push(name);
};

Reflect.set(globalThis, '__fakes', {
  supabase,
  createMMKV: ({ id }: { id: string }) => {
    const store = stores.get(id) ?? new Map<string, string>();
    stores.set(id, store);
    return {
      set: (key: string, value: string) => store.set(key, value),
      getString: (key: string) => store.get(key),
      remove: (key: string) => store.delete(key),
    };
  },
  queryClient: {
    clear: record('queryClient.clear'),
    resetQueries: record('queryClient.resetQueries'),
    cancelQueries: async () => {},
    invalidateQueries: async () => {},
  },
  clearOffline: record('clearOffline'),
  resetPlayer: record('resetPlayer'),
  resetAnalytics: record('resetAnalytics'),
  identify: (id: string) => calls.push(`identify ${id}`),
  track: () => {},
  pullPrefs: record('pullPrefs'),
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  GoogleSignin: {
    configure: () => {},
    hasPlayServices: async () => true,
    signIn: async () => ({ type: 'success', data: { idToken: 'id-token', user: { name: 'Ann' } } }),
    getTokens: async () => ({ accessToken: 'access-token' }),
  },
});

const fake = (...names: string[]) =>
  `data:text/javascript,${names.map((name) => `export const ${name} = globalThis.__fakes.${name};`).join('')}`;

const FAKES: Record<string, string> = {
  'react-native': fake('AppState'),
  'react-native-mmkv': fake('createMMKV'),
  '@invertase/react-native-apple-authentication': 'data:text/javascript,export const appleAuth = {};',
  '@react-native-google-signin/google-signin': fake('GoogleSignin'),
  './supabase.ts': fake('supabase'),
  './query.tsx': fake('queryClient'),
  './random.ts': 'data:text/javascript,export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));',
  './analytics.ts': fake('identify', 'resetAnalytics', 'track'),
  './prefs.ts': fake('pullPrefs'),
  '../data/offline.ts': fake('clearOffline'),
  './player.ts': fake('resetPlayer'),
  '../data/profile.ts': 'data:text/javascript,export const profileKey = ["profile"];',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const url = FAKES[specifier];
    return url ? { url, shortCircuit: true } : nextResolve(specifier, context);
  },
});
