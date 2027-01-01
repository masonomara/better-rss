import type { Json } from '@better-rss/server/database.types.ts';
import { appleAuth } from '@invertase/react-native-apple-authentication';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { type AuthError, isAuthApiError, type User } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import { clearOffline } from '../data/offline.ts';
import { profileKey } from '../data/profile.ts';
import { identify, resetAnalytics, track } from './analytics.ts';
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from './config.ts';
import { resetPlayer } from './player.ts';
import { pullPrefs } from './prefs.ts';
import { queryClient } from './query.tsx';
import { randomBytes } from './random.ts';
import { supabase } from './supabase.ts';

const storage = createMMKV({ id: 'session' });

const DAY_MS = 24 * 60 * 60 * 1000;
const MERGE_WINDOW_MS = 15 * 60 * 1000;
const PENDING_MERGE = 'pending_merge';

let creatingGuest: ReturnType<typeof supabase.auth.signInAnonymously> | null = null;
let signingOut = false;
let currentUser: User | null = null;
const listeners = new Set<() => void>();

function startGuest(): void {
  if (creatingGuest) return;
  creatingGuest = supabase.auth.signInAnonymously().finally(() => {
    creatingGuest = null;
  });
}

function setUser(user: User | null): void {
  currentUser = user;
  for (const notify of listeners) notify();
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

function savePendingMerge(token: string): void {
  storage.set(PENDING_MERGE, JSON.stringify({ token, at: Date.now() }));
}

function clearPendingMerge(): void {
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

async function resumePendingMerge(): Promise<void> {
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

export function startSession(): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      setUser(session?.user ?? null);
      if (event === 'SIGNED_OUT') {
        const asked = signingOut;
        signingOut = false;
        track(asked ? 'logout' : 'session_lost', {});
        // Reset the player first, so clear() also drops anything it queued.
        resetPlayer();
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

type ProviderCredential = {
  provider: 'apple' | 'google';
  token: string;
  nonce?: string;
  accessToken?: string;
  authorizationCode?: string;
  fullName?: string;
};

const randomNonce = () => Array.from(randomBytes(16), (byte) => byte.toString(16).padStart(2, '0')).join('');

async function appleCredential(): Promise<ProviderCredential> {
  const nonce = randomNonce();
  const response = await appleAuth.performRequest({
    requestedOperation: appleAuth.Operation.LOGIN,
    requestedScopes: [appleAuth.Scope.EMAIL, appleAuth.Scope.FULL_NAME],
    nonce,
  });
  if (!response.identityToken) throw new Error('Apple returned no identity token');
  const { givenName, familyName } = response.fullName ?? {};
  return {
    provider: 'apple',
    token: response.identityToken,
    nonce,
    authorizationCode: response.authorizationCode ?? undefined,
    fullName: [givenName, familyName].filter(Boolean).join(' ') || undefined,
  };
}

async function googleCredential(): Promise<ProviderCredential> {
  GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID });
  await GoogleSignin.hasPlayServices();
  const response = await GoogleSignin.signIn();
  if (response.type !== 'success' || !response.data.idToken)
    throw new Error('Google sign-in was cancelled or returned no token');
  const { accessToken } = await GoogleSignin.getTokens();
  return {
    provider: 'google',
    token: response.data.idToken,
    accessToken,
    fullName: response.data.user.name ?? undefined,
  };
}

async function guestAgeDays(): Promise<number> {
  const { data } = await supabase.auth.getSession();
  const created = data.session?.user.created_at;
  return created ? Math.max(0, Math.floor((Date.now() - Date.parse(created)) / DAY_MS)) : 0;
}

async function isGuest(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.is_anonymous === true;
}

async function withMerge(signIn: () => Promise<{ error: AuthError | null }>): Promise<boolean> {
  let token: string | null = null;
  if (await isGuest()) {
    const minted = await supabase.rpc('create_merge_token');
    if (minted.error) throw minted.error;
    token = minted.data;
    savePendingMerge(token);
  }
  const { error } = await signIn();
  if (error) {
    clearPendingMerge();
    throw error;
  }
  if (!token) return false;
  let merged = await supabase.rpc('merge_guest', { p_token: token });
  if (merged.error) merged = await supabase.rpc('merge_guest', { p_token: token });
  if (merged.error) throw merged.error;
  clearPendingMerge();
  return true;
}

async function keepAppleToken(credential: ProviderCredential): Promise<void> {
  if (credential.provider !== 'apple' || !credential.authorizationCode) return;
  const { error } = await supabase.functions.invoke('api/apple-token', {
    body: { code: credential.authorizationCode },
  });
  if (error) console.warn('apple-token', error.message);
}

/** Gives a new account the name Apple or Google shared, unless its profile already has one. */
async function seedPreferredName(fullName: string | undefined): Promise<void> {
  const name = fullName?.trim().slice(0, 50);
  if (!name) return;
  try {
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    const { error } = await supabase
      .from('profiles')
      .upsert({ user_id: data.user.id, preferred_name: name }, { onConflict: 'user_id', ignoreDuplicates: true });
    if (error) return;
    await queryClient.cancelQueries({ queryKey: profileKey });
    await queryClient.invalidateQueries({ queryKey: profileKey });
  } catch {
    // Best-effort seed; user can edit name in Profile settings.
  }
}

export async function continueWith(provider: 'apple' | 'google'): Promise<void> {
  const credential = provider === 'apple' ? await appleCredential() : await googleCredential();
  const age = await guestAgeDays();
  const idToken = {
    provider: credential.provider,
    token: credential.token,
    nonce: credential.nonce,
    access_token: credential.accessToken,
  };
  const linked = await supabase.auth.linkIdentity(idToken);
  if (!linked.error) {
    await supabase.auth.refreshSession();
    await seedPreferredName(credential.fullName);
    await keepAppleToken(credential);
    track('signup', { method: credential.provider, guest_age_days: age });
    return;
  }
  if (!isAuthApiError(linked.error) || linked.error.code !== 'identity_already_exists') throw linked.error;
  const merged = await withMerge(() => supabase.auth.signInWithIdToken(idToken));
  await keepAppleToken(credential);
  track('login', { method: credential.provider, merged });
}

export type EmailStart = { email: string; mode: 'link' | 'login' };

export async function startEmail(raw: string): Promise<EmailStart> {
  const email = raw.trim().toLowerCase();
  const linked = await supabase.auth.updateUser({ email });
  if (!linked.error) return { email, mode: 'link' };
  if (!isAuthApiError(linked.error) || linked.error.code !== 'email_exists') throw linked.error;
  const sent = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (sent.error) throw sent.error;
  return { email, mode: 'login' };
}

export async function finishEmail({ email, mode }: EmailStart, code: string): Promise<void> {
  if (mode === 'link') {
    const age = await guestAgeDays();
    const verified = await supabase.auth.verifyOtp({ email, token: code, type: 'email_change' });
    if (verified.error) throw verified.error;
    track('signup', { method: 'email', guest_age_days: age });
    return;
  }
  const merged = await withMerge(() => supabase.auth.verifyOtp({ email, token: code, type: 'email' }));
  track('login', { method: 'email', merged });
}

export async function resendCode({ email, mode }: EmailStart): Promise<void> {
  const { error } =
    mode === 'link'
      ? await supabase.auth.resend({ type: 'email_change', email })
      : await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) throw error;
}

export async function logOut(): Promise<void> {
  signingOut = true;
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('api/delete-account', { method: 'POST' });
  if (error) throw error;
  track('account_delete', {});
  await logOut();
}

const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: 'That code is wrong. Check it and try again.',
  otp_disabled: 'Check the email address.',
  user_not_found: 'Check the email address.',
  validation_failed: 'Check the email address.',
  email_address_invalid: 'Check the email address.',
  otp_expired: 'That code expired. Send a new one.',
  over_email_send_rate_limit: 'Too many emails. Try again in a few minutes.',
};

export function authMessage(error: unknown): string {
  return (
    (isAuthApiError(error) && error.code ? AUTH_MESSAGES[error.code] : undefined) ?? 'Something went wrong. Try again.'
  );
}
