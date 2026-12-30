import { appleAuth } from '@invertase/react-native-apple-authentication';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from '../lib/config.ts';

export type ProviderCredential = {
  provider: 'apple' | 'google';
  token: string;
  nonce?: string;
  accessToken?: string;
  authorizationCode?: string;
  fullName?: string;
};

const randomNonce = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export async function appleCredential(): Promise<ProviderCredential> {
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

export async function googleCredential(): Promise<ProviderCredential> {
  GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID });
  await GoogleSignin.hasPlayServices();
  const response = await GoogleSignin.signIn();
  if (response.type !== 'success' || !response.data.idToken) throw new Error('Google sign-in was cancelled or returned no token');
  const { accessToken } = await GoogleSignin.getTokens();
  return {
    provider: 'google',
    token: response.data.idToken,
    accessToken,
    fullName: response.data.user.name ?? undefined,
  };
}
