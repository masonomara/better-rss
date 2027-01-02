import { importPKCS8, SignJWT } from 'jose';

const APPLE_AUDIENCE = 'https://appleid.apple.com';

type AppleConfig = { teamId: string; keyId: string; clientId: string; privateKey: string };

function appleConfig(): AppleConfig {
  const read = (name: string) => {
    const value = Deno.env.get(name);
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

async function postAppleForm(path: string, params: Record<string, string>): Promise<Response> {
  const config = appleConfig();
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

export function exchangeAuthorizationCode(code: string): Promise<Response> {
  return postAppleForm('/auth/token', { code, grant_type: 'authorization_code' });
}

export function revokeRefreshToken(token: string): Promise<Response> {
  return postAppleForm('/auth/revoke', { token, token_type_hint: 'refresh_token' });
}
