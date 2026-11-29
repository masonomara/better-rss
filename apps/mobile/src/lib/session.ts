import type { Json } from '@better-rss/core/database.types.ts';
import type { User } from '@supabase/supabase-js';
import type { QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import { clearOffline } from '../data/offline.ts';
import { identify, resetAnalytics, track } from './analytics.ts';
import { pullPrefs } from './prefs.ts';
import { supabase } from './supabase.ts';

const storage = createMMKV({ id: 'session' });

const MERGE_WINDOW_MS = 15 * 60 * 1000;
const PENDING_MERGE = 'pending_merge';

let creatingGuest: ReturnType<typeof supabase.auth.signInAnonymously> | null = null;
let signingOut = false;
let currentUser: User | null = null;
const listeners = new Set<() => void>();

function startGuest(): void {
  creatingGuest ??= supabase.auth.signInAnonymously().finally(() => {
    creatingGuest = null;
  });
}

function setUser(user: User | null): void {
  currentUser = user;
  listeners.forEach((notify) => notify());
}

export function markSigningOut(): void {
  signingOut = true;
}

export function useUser(): User | null {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => currentUser,
  );
}

export async function whenSignedIn(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (data.session) return;
  await new Promise<void>((resolve) => {
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) return;
      listener.subscription.unsubscribe();
      resolve();
    });
  });
}

export function savePendingMerge(token: string): void {
  storage.set(PENDING_MERGE, JSON.stringify({ token, at: Date.now() }));
}

export function clearPendingMerge(): void {
  storage.remove(PENDING_MERGE);
}

function readPendingMerge(): { token: string; at: number } | null {
  const raw = storage.getString(PENDING_MERGE);
  if (!raw) return null;
  let value: Json;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { token, at } = value;
  return typeof token === 'string' && typeof at === 'number' ? { token, at } : null;
}

export async function resumePendingMerge(): Promise<void> {
  const pending = readPendingMerge();
  if (!pending) return;
  const { data } = await supabase.auth.getSession();
  if (!data.session || data.session.user.is_anonymous) return;
  if (Date.now() - pending.at < MERGE_WINDOW_MS) {
    const { error } = await supabase.rpc('merge_guest', { p_token: pending.token });
    if (error && error.code !== '22023') return;
  }
  clearPendingMerge();
}

export function startSession(queryClient: QueryClient): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      setUser(session?.user ?? null);
      if (event === 'SIGNED_OUT') {
        const asked = signingOut;
        signingOut = false;
        track(asked ? 'logout' : 'session_lost', {});
        queryClient.clear();
        clearOffline();
        resetAnalytics();
        startGuest();
        return;
      }
      const userId = session?.user.id;
      if (!userId || userId === storage.getString('user_id')) return;
      const isNewGuest = storage.getString('user_id') === undefined && session.user.is_anonymous === true;
      storage.set('user_id', userId);
      queryClient.resetQueries();
      identify(userId);
      pullPrefs();
      if (isNewGuest) track('guest_start', {});
    }, 0);
  });

  supabase.auth.getSession().then(({ data: current, error }) => {
    if (!current.session && !error) startGuest();
    else resumePendingMerge();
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
