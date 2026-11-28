import type { Database, Json } from '@better-rss/core/database.types.ts';
import { asObject, numberOr } from '@better-rss/core/json.ts';
import { readArticle } from '@better-rss/server/article.ts';
import { supabaseArticleStore } from '@better-rss/server/store.ts';
import { createClient } from '@supabase/supabase-js';

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
    const admin = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const { data: auth } = await admin.auth.getClaims(jwt);
    const userId = auth?.claims.sub;
    if (!userId) return new Response('unauthorized', { status: 401 });

    const body: Json = await req.json().catch(() => null);
    const itemId = numberOr(asObject(body)?.item_id, 0);
    if (!Number.isInteger(itemId) || itemId <= 0) return Response.json({ source: 'browser', reason: 'no_content' });

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    return Response.json(await readArticle(itemId, userId, ip, { store: supabaseArticleStore(admin) }));
  },
};
