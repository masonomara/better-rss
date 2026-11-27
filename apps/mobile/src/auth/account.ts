import { isAuthApiError, type AuthError } from '@supabase/supabase-js';
import { track, type AuthMethod } from '../lib/analytics.ts';
import { clearPendingMerge, markSigningOut, savePendingMerge } from '../lib/session.ts';
import { supabase } from '../lib/supabase.ts';
import type { ProviderCredential } from './credentials.ts';

export type Outcome = 'signed_up' | 'logged_in';

const DAY_MS = 24 * 60 * 60 * 1000;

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
  const { error } = await supabase.functions.invoke('apple-token', { body: { code: credential.authorizationCode } });
  if (error) console.warn('apple-token', error.message);
}

export async function continueWithProvider(credential: ProviderCredential): Promise<Outcome> {
  const age = await guestAgeDays();
  const linked = await supabase.auth.linkIdentity({
    provider: credential.provider,
    token: credential.token,
    nonce: credential.nonce,
    access_token: credential.accessToken,
  });
  if (!linked.error) {
    await supabase.auth.refreshSession();
    await keepAppleToken(credential);
    track('signup', { method: credential.provider, guest_age_days: age });
    return 'signed_up';
  }
  if (!isAuthApiError(linked.error) || linked.error.code !== 'identity_already_exists') throw linked.error;
  const merged = await withMerge(() =>
    supabase.auth.signInWithIdToken({
      provider: credential.provider,
      token: credential.token,
      nonce: credential.nonce,
      access_token: credential.accessToken,
    }),
  );
  await keepAppleToken(credential);
  track('login', { method: credential.provider, merged });
  return 'logged_in';
}

export async function startEmailSignUp(email: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ email });
  if (error) throw error;
}

export async function finishEmailSignUp(email: string, code: string, password: string): Promise<void> {
  const age = await guestAgeDays();
  const verified = await supabase.auth.verifyOtp({ email, token: code, type: 'email_change' });
  if (verified.error) throw verified.error;
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  track('signup', { method: 'email', guest_age_days: age });
}

export async function logInWithEmail(email: string, password: string): Promise<void> {
  const merged = await withMerge(() => supabase.auth.signInWithPassword({ email, password }));
  track('login', { method: 'email', merged });
}

export async function sendPasswordCode(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) throw error;
}

export async function resetPassword(email: string, code: string, password: string): Promise<void> {
  const merged = await withMerge(() => supabase.auth.verifyOtp({ email, token: code, type: 'recovery' }));
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  track('login', { method: 'email', merged });
}

export async function logOut(): Promise<void> {
  markSigningOut();
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) throw error;
  track('account_delete', {});
  await logOut();
}

export function isCancelled(error: Error): boolean {
  return /cancel/i.test(error.message);
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'Email or password is wrong.',
  email_exists: 'That email already has an account. Log in instead.',
  user_already_exists: 'That email already has an account. Log in instead.',
  weak_password: 'Use at least 8 characters.',
  otp_expired: 'That code expired. Send a new one.',
  over_email_send_rate_limit: 'Too many emails. Try again in a few minutes.',
};

export function authMessage(error: Error): string {
  return (isAuthApiError(error) && error.code ? MESSAGES[error.code] : undefined) ?? 'Something went wrong. Try again.';
}
