import { isAuthApiError, type AuthError } from '@supabase/supabase-js';
import { profileKey } from '../data/profile.ts';
import { track } from '../lib/analytics.ts';
import { queryClient } from '../lib/query.tsx';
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
  const { error } = await supabase.functions.invoke('api/apple-token', { body: { code: credential.authorizationCode } });
  if (error) console.warn('apple-token', error.message);
}

export async function continueWithProvider(credential: ProviderCredential): Promise<Outcome> {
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
    const seededName = credential.fullName?.trim().slice(0, 50);
    if (seededName) {
      try {
        const { data } = await supabase.auth.getUser();
        if (data.user) {
          const { error } = await supabase
            .from('profiles')
            .upsert({ user_id: data.user.id, preferred_name: seededName }, { onConflict: 'user_id', ignoreDuplicates: true });
          if (!error) {
            await queryClient.cancelQueries({ queryKey: profileKey });
            await queryClient.invalidateQueries({ queryKey: profileKey });
          }
        }
      } catch {
        // Best-effort seed; user can edit name in Profile settings.
      }
    }
    await keepAppleToken(credential);
    track('signup', { method: credential.provider, guest_age_days: age });
    return 'signed_up';
  }
  if (!isAuthApiError(linked.error) || linked.error.code !== 'identity_already_exists') throw linked.error;
  const merged = await withMerge(() => supabase.auth.signInWithIdToken(idToken));
  await keepAppleToken(credential);
  track('login', { method: credential.provider, merged });
  return 'logged_in';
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

export async function finishEmail({ email, mode }: EmailStart, code: string): Promise<Outcome> {
  if (mode === 'link') {
    const age = await guestAgeDays();
    const verified = await supabase.auth.verifyOtp({ email, token: code, type: 'email_change' });
    if (verified.error) throw verified.error;
    track('signup', { method: 'email', guest_age_days: age });
    return 'signed_up';
  }
  const merged = await withMerge(() => supabase.auth.verifyOtp({ email, token: code, type: 'email' }));
  track('login', { method: 'email', merged });
  return 'logged_in';
}

export async function resendCode({ email, mode }: EmailStart): Promise<void> {
  const { error } =
    mode === 'link'
      ? await supabase.auth.resend({ type: 'email_change', email })
      : await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) throw error;
}

export async function logOut(): Promise<void> {
  markSigningOut();
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('api/delete-account', { method: 'POST' });
  if (error) throw error;
  track('account_delete', {});
  await logOut();
}

export function isCancelled(error: Error): boolean {
  return /cancel/i.test(error.message);
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'That code is wrong. Check it and try again.',
  otp_disabled: 'Check the email address.',
  user_not_found: 'Check the email address.',
  validation_failed: 'Check the email address.',
  email_address_invalid: 'Check the email address.',
  otp_expired: 'That code expired. Send a new one.',
  over_email_send_rate_limit: 'Too many emails. Try again in a few minutes.',
};

export function authMessage(error: unknown): string {
  return (isAuthApiError(error) && error.code ? MESSAGES[error.code] : undefined) ?? 'Something went wrong. Try again.';
}
