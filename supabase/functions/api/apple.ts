import { SignJWT, importPKCS8 } from 'jose';

export const APPLE_AUDIENCE = 'https://appleid.apple.com';

export type AppleConfig = { teamId: string; keyId: string; clientId: string; privateKey: string };

export function appleConfigFromEnv(env: { get(name: string): string | undefined }): AppleConfig {
  const read = (name: string) => {
    const value = env.get(name);
    if (!value) throw new Error(`${name} is not set`);
    return value;
  };
  return {
    teamId: read('APPLE_TEAM_ID'),
    keyId: read('APPLE_KEY_ID'),
    clientId: read('APPLE_CLIENT_ID'),
    privateKey: read('APPLE_PRIVATE_KEY'),
  };
}

export async function appleClientSecret(config: AppleConfig): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: config.keyId })
    .setIssuer(config.teamId)
    .setSubject(config.clientId)
    .setAudience(APPLE_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(await importPKCS8(config.privateKey, 'ES256'));
}

export async function exchangeAuthorizationCode(config: AppleConfig, code: string): Promise<Response> {
  return fetch(`${APPLE_AUDIENCE}/auth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: await appleClientSecret(config),
      code,
      grant_type: 'authorization_code',
    }),
  });
}

export async function revokeRefreshToken(config: AppleConfig, token: string): Promise<Response> {
  return fetch(`${APPLE_AUDIENCE}/auth/revoke`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: await appleClientSecret(config),
      token,
      token_type_hint: 'refresh_token',
    }),
  });
}
