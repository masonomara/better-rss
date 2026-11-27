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

export type FollowSource = 'url' | 'search' | 'explore_popular' | 'random' | 'category' | 'feed_page';
export type AuthMethod = 'apple' | 'google' | 'email';

type Events = {
  guest_start: Record<string, never>;
  session_lost: Record<string, never>;
  add_feed_attempt: { input_kind: InputKind | 'invalid'; result: 'found' | 'discovered' | 'no_feed' | 'error' };
  follow: { source: FollowSource };
  unfollow: { source: FollowSource | 'follows' };
  save: { list: 'bookmarks' | 'likes'; on: boolean };
  article_open: { mode: 'reader' | 'browser'; extract_score: null };
  reader_to_browser: Record<string, never>;
  share: Record<string, never>;
  search_empty: Record<string, never>;
  signup: { method: AuthMethod; guest_age_days: number };
  login: { method: AuthMethod; merged: boolean };
  logout: Record<string, never>;
  account_delete: Record<string, never>;
};

export function track<E extends keyof Events>(event: E, properties: Events[E]): void {
  posthog.capture(event, properties);
}

export function identify(userId: string): void {
  posthog.identify(userId);
}

export function resetAnalytics(): void {
  posthog.reset();
}
