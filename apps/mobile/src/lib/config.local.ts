// `pnpm start:local` makes Metro load this file wherever the app imports config.ts (see metro.config.js),
// so the app talks to the Supabase that `supabase start` runs on this machine. Everything else stays production.
import { Platform } from 'react-native';

// Spelled '../lib/config.ts', not './config.ts': Metro caches resolutions by folder and import text, so
// './config.ts' here would get the redirected answer cached for analytics.ts and import this file itself.
export * from '../lib/config.ts';

// The Android emulator reaches the host machine at 10.0.2.2.
export const SUPABASE_URL = Platform.OS === 'android' ? 'http://10.0.2.2:54321' : 'http://127.0.0.1:54321';
// The Supabase CLI's standard local key (printed by `supabase status`); not a secret.
export const SUPABASE_ANON_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
