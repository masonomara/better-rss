import type { Database, Json } from '@better-rss/core/database.types.ts';
import { asObject } from '@better-rss/server/json.ts';
import { createClient } from '@supabase/supabase-js';
import { appleConfigFromEnv, exchangeAuthorizationCode, revokeRefreshToken } from '../_shared/apple.ts';
import { hasSpikeKey } from '../_shared/guard.ts';

export default {
  async fetch(req: Request): Promise<Response> {
    if (hasSpikeKey(req, Deno.env.get('SPIKE_KEY'))) {
      const revokeFor = new URL(req.url).searchParams.get('revoke');
      if (revokeFor) {
        const spikeAdmin = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
          auth: { persistSession: false },
        });
        const { data: token } = await spikeAdmin.rpc('read_apple_refresh_token', { p_user_id: revokeFor });
        if (!token) return new Response('no stored token', { status: 404 });
        const revoked = await revokeRefreshToken(appleConfigFromEnv(Deno.env), token);
        return new Response(`${revoked.status} ${await revoked.text()}`);
      }
      const probe = await exchangeAuthorizationCode(appleConfigFromEnv(Deno.env), 'invalid-code');
      return new Response(`${probe.status} ${await probe.text()}`);
    }
    const admin = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const { data } = await admin.auth.getUser(jwt);
    if (!data.user || data.user.is_anonymous) return new Response('unauthorized', { status: 401 });

    const body: Json = await req.json().catch(() => null);
    const code = asObject(body)?.code;
    if (typeof code !== 'string' || !code) return new Response('code is required', { status: 400 });

    const exchanged = await exchangeAuthorizationCode(appleConfigFromEnv(Deno.env), code);
    if (!exchanged.ok) return new Response(await exchanged.text(), { status: 502 });

    const tokens: Json = await exchanged.json();
    const refresh = asObject(tokens)?.refresh_token;
    if (typeof refresh !== 'string') return new Response('apple returned no refresh token', { status: 502 });

    const stored = await admin.rpc('store_apple_refresh_token', { p_user_id: data.user.id, p_token: refresh });
    return stored.error ? new Response(stored.error.message, { status: 500 }) : new Response(null, { status: 204 });
  },
};
