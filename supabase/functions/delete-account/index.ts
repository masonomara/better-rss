import type { Database } from '@better-rss/core/database.types.ts';
import { createClient } from '@supabase/supabase-js';
import { appleConfigFromEnv, revokeRefreshToken } from '../_shared/apple.ts';

export default {
  async fetch(req: Request): Promise<Response> {
    const admin = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const { data } = await admin.auth.getUser(jwt);
    const user = data.user;
    if (!user) return new Response('unauthorized', { status: 401 });

    const stored = await admin.rpc('read_apple_refresh_token', { p_user_id: user.id });
    if (stored.data) {
      try {
        const revoked = await revokeRefreshToken(appleConfigFromEnv(Deno.env), stored.data);
        if (!revoked.ok) console.error('apple revoke failed', user.id, revoked.status);
      } catch (error) {
        console.error('apple revoke failed', user.id, error instanceof Error ? error.message : String(error));
      }
      await admin.rpc('delete_apple_refresh_token', { p_user_id: user.id });
    }

    const deleted = await admin.auth.admin.deleteUser(user.id);
    if (deleted.error) return new Response(deleted.error.message, { status: 500 });
    return new Response(null, { status: 204 });
  },
};
