import type { Database, Json } from '@better-rss/server/database.types.ts';
import { readArticle } from '@better-rss/server/article.ts';
import { ingestUrl } from '@better-rss/server/ingest.ts';
import { supabaseArticleStore, supabaseStore } from '@better-rss/server/store.ts';
import type { AddFeedResponse } from '@better-rss/server/types.ts';
import { asObject, numberOr } from '@better-rss/server/util.ts';
import { isPrivateFeedUrl } from '@better-rss/server/url.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { exchangeAuthorizationCode, revokeRefreshToken } from './apple.ts';

type ServiceClient = SupabaseClient<Database>;

function serviceClient(): ServiceClient {
  return createClient<Database>(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { persistSession: false } },
  );
}

function routeOf(req: Request): string {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  if (path.endsWith('/api')) return '/';
  const idx = path.indexOf('/api/');
  return idx === -1 ? path || '/' : path.slice(idx + '/api'.length);
}

const unauthorized = () => new Response('unauthorized', { status: 401 });
const replyFeed = (body: AddFeedResponse) => Response.json(body);
const domainOf = (input: string) => URL.parse(input.includes('://') ? input : `https://${input}`)?.hostname ?? null;
const clientIp = (req: Request) => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;

async function readBody(req: Request) {
  const body: Json = await req.json().catch(() => null);
  return asObject(body);
}

async function claimsUserId(admin: ServiceClient, jwt: string): Promise<string | null> {
  const { data } = await admin.auth.getClaims(jwt);
  return data?.claims.sub ?? null;
}

function addFeedErrorReason(reason: string): 'invalid_url' | 'blocked' | 'unreachable' {
  if (reason === 'invalid_url') return 'invalid_url';
  if (reason.startsWith('blocked')) return 'blocked';
  return 'unreachable';
}

async function handleAddFeed(req: Request, admin: ServiceClient, jwt: string): Promise<Response> {
  const userId = await claimsUserId(admin, jwt);
  if (!userId) return unauthorized();

  const body = await readBody(req);
  const input = body?.url;
  const isPrivate = body?.private === true;
  if (typeof input !== 'string') return replyFeed({ result: 'error', reason: 'invalid_url', domain: null });
  const domain = domainOf(input);

  const { data: allowed } = await admin.rpc('allow_discover', { p_user_id: userId, p_ip: clientIp(req) });
  if (!allowed) return replyFeed({ result: 'error', reason: 'rate_limited', domain });

  const outcome = await ingestUrl(input, { store: supabaseStore(admin), userId, isPrivate });
  switch (outcome.result) {
    case 'no_feed':
      if (!isPrivate && !isPrivateFeedUrl(input)) {
        await admin.rpc('note_requested_domain', { p_domain: outcome.domain });
      }
      return replyFeed({ result: 'no_feed', input_kind: outcome.inputKind, domain: outcome.domain });
    case 'error':
      return replyFeed({ result: 'error', reason: addFeedErrorReason(outcome.reason), domain });
    default: {
      const { data: feed, error } = await admin
        .from('feeds_public')
        .select('id, title, section, description, image_url, kind, is_private')
        .eq('id', outcome.feedId)
        .single();
      if (error) return replyFeed({ result: 'error', reason: 'unreachable', domain });
      return replyFeed({
        result: outcome.result,
        input_kind: outcome.inputKind,
        feed: { ...feed, title: feed.title ?? '', is_private: feed.is_private ?? outcome.isPrivate },
      });
    }
  }
}

async function handleArticle(req: Request, admin: ServiceClient, jwt: string): Promise<Response> {
  const userId = await claimsUserId(admin, jwt);
  if (!userId) return unauthorized();

  const itemId = numberOr((await readBody(req))?.item_id, 0);
  if (!Number.isInteger(itemId) || itemId <= 0) return Response.json({ source: 'browser', reason: 'no_content' });

  return Response.json(await readArticle(itemId, userId, clientIp(req), { store: supabaseArticleStore(admin) }));
}

async function handleAppleToken(req: Request, admin: ServiceClient, jwt: string): Promise<Response> {
  const { data } = await admin.auth.getUser(jwt);
  if (!data.user || data.user.is_anonymous) return unauthorized();

  const code = (await readBody(req))?.code;
  if (typeof code !== 'string' || !code) return new Response('code is required', { status: 400 });

  const exchanged = await exchangeAuthorizationCode(code);
  if (!exchanged.ok) return new Response(await exchanged.text(), { status: 502 });

  const tokens: Json = await exchanged.json();
  const refresh = asObject(tokens)?.refresh_token;
  if (typeof refresh !== 'string') return new Response('apple returned no refresh token', { status: 502 });

  const stored = await admin.rpc('store_apple_refresh_token', { p_user_id: data.user.id, p_token: refresh });
  return stored.error ? new Response(stored.error.message, { status: 500 }) : new Response(null, { status: 204 });
}

async function handleDeleteAccount(admin: ServiceClient, jwt: string): Promise<Response> {
  const { data } = await admin.auth.getUser(jwt);
  const user = data.user;
  if (!user) return unauthorized();

  const stored = await admin.rpc('read_apple_refresh_token', { p_user_id: user.id });
  if (stored.data) {
    try {
      const revoked = await revokeRefreshToken(stored.data);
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
    if (!jwt) return unauthorized();

    const admin = serviceClient();

    switch (routeOf(req)) {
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
