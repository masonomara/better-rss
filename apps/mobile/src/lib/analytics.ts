import PostHog from 'posthog-react-native';
import { createMMKV } from 'react-native-mmkv';
import type { InputKind } from './api.ts';
import { backend } from './backend.ts';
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
  disabled: backend === 'local',
});

export type FollowSource = 'url' | 'search' | 'explore_popular' | 'random' | 'topic' | 'feed_page' | 'inline';
export type AaSetting =
  | 'size'
  | 'theme'
  | 'font'
  | 'bold'
  | 'customize'
  | 'line'
  | 'letters'
  | 'words'
  | 'margins'
  | 'justify'
  | 'appearance'
  | 'reset';
export type NewCount = '0' | '1-10' | '11-50' | '51-200' | '200+';
type AuthMethod = 'apple' | 'google' | 'email';

type Events = {
  guest_start: Record<string, never>;
  session_lost: Record<string, never>;
  add_feed_attempt: { input_kind: InputKind | 'invalid'; result: 'found' | 'discovered' | 'no_feed' | 'error' };
  follow: { source: FollowSource };
  unfollow: { source: FollowSource | 'follows' };
  save: { list: 'bookmarks' | 'likes'; on: boolean };
  article_open: {
    mode: 'reader' | 'browser';
    source: 'feed' | 'extracted' | 'browser' | 'offline';
    extract_score: number | null;
  };
  aa_change: { setting: AaSetting };
  position_restore: { new_count: NewCount };
  tag_chip: Record<string, never>;
  offline_open: Record<string, never>;
  inline_impression: { slot: number };
  opml_import: { feeds: number; followed: number; queued: number };
  opml_export: { feeds: number };
  prefs_sync_failed: Record<string, never>;
  $exception: { message: string; stack: string; fatal: boolean };
  reader_to_browser: Record<string, never>;
  share: Record<string, never>;
  search_empty: Record<string, never>;
  signup: { method: AuthMethod; guest_age_days: number };
  login: { method: AuthMethod; merged: boolean };
  logout: Record<string, never>;
  account_delete: Record<string, never>;
  episode_play: { source: 'row' | 'bar' | 'player'; resumed: boolean };
  player_open: Record<string, never>;
  // No URL or video ID, like the podcast events.
  video_play: Record<string, never>;
  video_error: { code: number | null };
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

export function flushAnalytics(): Promise<void> {
  return Promise.race([posthog.flush(), new Promise<void>((resolve) => setTimeout(resolve, 1000))]);
}
