import type { AddFeedResponse, FeedCard } from '@better-rss/core/api.ts';
import type { Database, Json } from '@better-rss/core/database.types.ts';
import { asObject, numberOr } from '@better-rss/core/json.ts';
import { readArticle } from '@better-rss/server/article.ts';
import { ingestUrl } from '@better-rss/server/ingest.ts';
import { supabaseArticleStore, supabaseStore } from '@better-rss/server/store.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { appleConfigFromEnv, exchangeAuthorizationCode, revokeRefreshToken } from './apple.ts';

type Admin = SupabaseClient<Database>;
type FeedRow = Pick<
  Database['public']['Views']['feeds_public']['Row'],
  'id' | 'title' | 'section' | 'description' | 'image_url' | 'kind'
>;

const replyFeed = (body: AddFeedResponse) => Response.json(body);
const domainOf = (input: string) => URL.parse(input.includes('://') ? input : `https://${input}`)?.hostname ?? null;
const clientIp = (req: Request) => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;

function routeOf(req: Request, name: string): string {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  const segment = `/${name}`;
  if (path === segment || path.endsWith(segment)) return '/';
  const idx = path.indexOf(`${segment}/`);
  return idx === -1 ? path || '/' : path.slice(idx + segment.length);
}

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

async function handleAddFeed(req: Request, admin: Admin, jwt: string): Promise<Response> {
  const { data: auth } = await admin.auth.getClaims(jwt);
  const userId = auth?.claims.sub;
  if (!userId) return new Response('unauthorized', { status: 401 });

  const body: Json = await req.json().catch(() => null);
  const input = asObject(body)?.url;
  if (typeof input !== 'string') return replyFeed({ result: 'error', reason: 'invalid_url', domain: null });
  const domain = domainOf(input);

  const { data: allowed } = await admin.rpc('allow_discover', { p_user_id: userId, p_ip: clientIp(req) });
  if (!allowed) return replyFeed({ result: 'error', reason: 'rate_limited', domain });

  const outcome = await ingestUrl(input, { store: supabaseStore(admin) });
  switch (outcome.result) {
    case 'no_feed':
      await admin.rpc('note_requested_domain', { p_domain: outcome.domain });
      return replyFeed({ result: 'no_feed', input_kind: outcome.inputKind, domain: outcome.domain });
    case 'error':
      return replyFeed({
        result: 'error',
        reason:
          outcome.reason === 'invalid_url'
            ? 'invalid_url'
            : outcome.reason.startsWith('blocked')
              ? 'blocked'
              : 'unreachable',
        domain,
      });
    default: {
      const { data: feed, error } = await admin
        .from('feeds_public')
        .select('id, title, section, description, image_url, kind')
        .eq('id', outcome.feedId)
        .single();
      if (error) return replyFeed({ result: 'error', reason: 'unreachable', domain });
      return replyFeed({ result: outcome.result, input_kind: outcome.inputKind, feed: feedCard(feed) });
    }
  }
}

async function handleArticle(req: Request, admin: Admin, jwt: string): Promise<Response> {
  const { data: auth } = await admin.auth.getClaims(jwt);
  const userId = auth?.claims.sub;
  if (!userId) return new Response('unauthorized', { status: 401 });

  const body: Json = await req.json().catch(() => null);
  const itemId = numberOr(asObject(body)?.item_id, 0);
  if (!Number.isInteger(itemId) || itemId <= 0) return Response.json({ source: 'browser', reason: 'no_content' });

  return Response.json(await readArticle(itemId, userId, clientIp(req), { store: supabaseArticleStore(admin) }));
}

async function handleAppleToken(req: Request, admin: Admin, jwt: string): Promise<Response> {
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
}

async function handleDeleteAccount(admin: Admin, jwt: string): Promise<Response> {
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
}

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
    const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    if (!jwt) return new Response('unauthorized', { status: 401 });

    const admin = createClient<Database>(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { persistSession: false } },
    );

    switch (routeOf(req, 'api')) {
      case '/add-feed':
        return handleAddFeed(req, admin, jwt);
      case '/article':
        return handleArticle(req, admin, jwt);
      case '/apple-token':
        return handleAppleToken(req, admin, jwt);
      case '/delete-account':
        return handleDeleteAccount(admin, jwt);
      default:
        return new Response('not found', { status: 404 });
    }
  },
};
