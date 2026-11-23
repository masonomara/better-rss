import type { AddFeedResponse, FeedCard } from '@better-rss/core/api.ts';
import type { Database, Json } from '@better-rss/core/database.types.ts';
import { ingestUrl } from '@better-rss/server/ingest.ts';
import { asObject } from '@better-rss/server/json.ts';
import { supabaseStore } from '@better-rss/server/store.ts';
import { createClient } from '@supabase/supabase-js';

const reply = (body: AddFeedResponse) => Response.json(body);
const domainOf = (input: string) => URL.parse(input.includes('://') ? input : `https://${input}`)?.hostname ?? null;

export default {
  async fetch(req: Request): Promise<Response> {
    const admin = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const { data: auth } = await admin.auth.getClaims(jwt);
    const userId = auth?.claims.sub;
    if (!userId) return new Response('unauthorized', { status: 401 });

    const body: Json = await req.json().catch(() => null);
    const input = asObject(body)?.url;
    if (typeof input !== 'string') return reply({ result: 'error', reason: 'invalid_url', domain: null });
    const domain = domainOf(input);

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const { data: allowed } = await admin.rpc('allow_discover', { p_user_id: userId, p_ip: ip });
    if (!allowed) return reply({ result: 'error', reason: 'rate_limited', domain });

    const outcome = await ingestUrl(input, { store: supabaseStore(admin) });
    switch (outcome.result) {
      case 'no_feed':
        await admin.rpc('note_requested_domain', { p_domain: outcome.domain });
        return reply({ result: 'no_feed', input_kind: outcome.inputKind, domain: outcome.domain });
      case 'error':
        return reply({
          result: 'error',
          reason: outcome.reason === 'invalid_url' ? 'invalid_url' : outcome.reason.startsWith('blocked') ? 'blocked' : 'unreachable',
          domain,
        });
      default: {
        const { data: feed, error } = await admin
          .from('feeds_public')
          .select('id, title, section, description, image_url, kind')
          .eq('id', outcome.feedId)
          .single();
        if (error) return reply({ result: 'error', reason: 'unreachable', domain });
        return reply({ result: outcome.result, input_kind: outcome.inputKind, feed: feedCard(feed) });
      }
    }
  },
};

type FeedRow = Pick<Database['public']['Views']['feeds_public']['Row'], 'id' | 'title' | 'section' | 'description' | 'image_url' | 'kind'>;

function feedCard(row: FeedRow): FeedCard {
  return {
    id: row.id,
    title: row.title ?? '',
    section: row.section,
    description: row.description,
    image_url: row.image_url,
    kind: row.kind,
  };
}
