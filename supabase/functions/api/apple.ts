import { SignJWT, importPKCS8 } from 'jose';

const APPLE_AUDIENCE = 'https://appleid.apple.com';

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

async function appleClientSecret(config: AppleConfig): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: config.keyId })
    .setIssuer(config.teamId)
    .setSubject(config.clientId)
    .setAudience(APPLE_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(await importPKCS8(config.privateKey, 'ES256'));
}

async function postAppleForm(
  config: AppleConfig,
  path: string,
  params: Record<string, string>,
): Promise<Response> {
  return fetch(`${APPLE_AUDIENCE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: await appleClientSecret(config),
      ...params,
    }),
  });
}

export function exchangeAuthorizationCode(config: AppleConfig, code: string): Promise<Response> {
  return postAppleForm(config, '/auth/token', { code, grant_type: 'authorization_code' });
}

export function revokeRefreshToken(config: AppleConfig, token: string): Promise<Response> {
  return postAppleForm(config, '/auth/revoke', { token, token_type_hint: 'refresh_token' });
}
