import { supabase } from '../lib/supabase.ts';
import type { ProviderCredential } from './credentials.ts';

export async function linkToGuest(credential: ProviderCredential): Promise<string> {
  const { data, error } = await supabase.auth.linkIdentity({
    provider: credential.provider,
    token: credential.token,
    nonce: credential.nonce,
    access_token: credential.accessToken,
  });
  if (error) throw error;
  return `linked, same session user ${data.user?.id}, anonymous=${data.user?.is_anonymous}`;
}

export async function signInAndMerge(credential: ProviderCredential): Promise<string> {
  const minted = await supabase.rpc('create_merge_token');
  if (minted.error) throw minted.error;
  const signedIn = await supabase.auth.signInWithIdToken({
    provider: credential.provider,
    token: credential.token,
    nonce: credential.nonce,
    access_token: credential.accessToken,
  });
  if (signedIn.error) throw signedIn.error;
  const merged = await supabase.rpc('merge_guest', { p_token: minted.data });
  if (merged.error) throw merged.error;
  return `signed in as ${signedIn.data.user?.id}, merge result ${JSON.stringify(merged.data)}`;
}

export async function linkEmail(email: string): Promise<string> {
  const { data, error } = await supabase.auth.updateUser({ email });
  if (error) throw error;
  return `verification sent to ${data.user.new_email ?? email}`;
}

export async function setPassword(password: string): Promise<string> {
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  return `password set, user ${data.user.id}, anonymous=${data.user.is_anonymous}`;
}

export async function sendAppleCode(authorizationCode: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('apple-token', { body: { code: authorizationCode } });
  if (error) throw error;
  return `apple-token responded ${JSON.stringify(data)}`;
}
