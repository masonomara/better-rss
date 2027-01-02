/**
 * Which Supabase the app talks to. Release builds: always production. Debug builds: local Supabase,
 * unless switched from the dev menu (Cmd+D on the simulator). Switching signs out and clears cached data,
 * so nothing from one backend leaks into the other.
 */
import { DevSettings, Platform } from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.ts';

type Backend = 'local' | 'production';

// The Android emulator reaches the host machine at 10.0.2.2.
const LOCAL_URL = Platform.OS === 'android' ? 'http://10.0.2.2:54321' : 'http://127.0.0.1:54321';
// The Supabase CLI's standard local key (printed by `supabase status`); not a secret.
const LOCAL_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
// Every store that holds one backend's user, items or queued writes.
const BACKEND_STORES = ['auth', 'session', 'query', 'offline', 'prefs', 'player'];

const settings = __DEV__ ? createMMKV({ id: 'dev-backend' }) : null;

export const backend: Backend = settings
  ? ((settings.getString('backend') as Backend | undefined) ?? 'local')
  : 'production';

// `__DEV__ &&` lets release builds drop the local values entirely.
export const SUPABASE =
  __DEV__ && backend === 'local' ? { url: LOCAL_URL, key: LOCAL_KEY } : { url: SUPABASE_URL, key: SUPABASE_ANON_KEY };

// Stores are cleared on the launch after a switch, before anything reads them. Clearing them before the
// reload would race the query cache writing itself back.
if (settings?.getBoolean('wipe')) {
  for (const id of BACKEND_STORES) createMMKV({ id }).clearAll();
  settings.remove('wipe');
}

function restartWith(next: Backend) {
  settings?.set('backend', next);
  settings?.set('wipe', true);
  DevSettings.reload(`Switching to ${next} Supabase`);
}

if (settings) {
  const other: Backend = backend === 'local' ? 'production' : 'local';
  DevSettings.addMenuItem(`Use ${other} Supabase`, () => restartWith(other));
  // After `supabase db reset` the app still holds a user that no longer exists.
  if (backend === 'local') DevSettings.addMenuItem('Reset local app data', () => restartWith('local'));
}
