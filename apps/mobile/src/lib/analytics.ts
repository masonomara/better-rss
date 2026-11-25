import type { InputKind } from '@better-rss/core/api.ts';
import PostHog from 'posthog-react-native';
import { createMMKV } from 'react-native-mmkv';
import { POSTHOG_HOST, POSTHOG_KEY } from './config.ts';

const storage = createMMKV({ id: 'posthog' });

const posthog = new PostHog(POSTHOG_KEY, {
  host: POSTHOG_HOST,
  persistence: 'file',
  customStorage: {
    getItem: (key) => storage.getString(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
  captureAppLifecycleEvents: true,
  enableSessionReplay: false,
});

type Events = {
  guest_start: Record<string, never>;
  session_lost: Record<string, never>;
  add_feed_attempt: { input_kind: InputKind | 'invalid'; result: 'found' | 'discovered' | 'no_feed' | 'error' };
  follow: { source: 'url' };
  unfollow: { source: 'library' };
  save: { list: 'bookmarks' | 'favorites'; on: boolean };
  article_open: { mode: 'reader' | 'browser'; extract_score: null };
  reader_to_browser: Record<string, never>;
};

export function track<E extends keyof Events>(event: E, properties: Events[E]): void {
  posthog.capture(event, properties);
}

export function identify(userId: string): void {
  posthog.identify(userId);
}
