import { Parser } from 'htmlparser2';
import type { InputKind } from './api.ts';
import type { FeedStore } from './feed-store.ts';
import type { RawFeed } from './feed-types.ts';
import { NotAFeedError, parseFeedBody } from './parse.ts';
import { persistFeed, refreshFeed } from './refresh.ts';
import {
  decodeBody,
  FetchError,
  type FetchErrorReason,
  type Fetcher,
  type FetchResult,
  safeFetch,
} from './safe-fetch.ts';
import { NEW_FEED } from './schedule.ts';
import { absoluteUrl, isPrivateFeedUrl, normalizeUrl } from './url.ts';

const FEED_TYPES = new Set([
  'application/rss+xml',
  'application/atom+xml',
  'application/feed+json',
  'application/rdf+xml',
]);

// Guessed when a page advertises no feed, tried after its alternate links.
const FEED_PROBES = ['/feed', '/rss', '/atom.xml', '/index.xml', '/feed.xml', '/rss.xml'];

export type HtmlHead = { feeds: string[]; ogImage: string | null; title: string | null };

const MAX_HEAD_CHARS = 512_000;

export function readHtmlHead(html: string, baseUrl: string): HtmlHead {
  const feeds: string[] = [];
  let ogImage: string | null = null;
  let twitterImage: string | null = null;
  let title = '';
  let inTitle = false;

  const parser = new Parser(
    {
      onopentag(name, attribs) {
        if (
          name === 'link' &&
          /\balternate\b/i.test(attribs.rel ?? '') &&
          FEED_TYPES.has((attribs.type ?? '').toLowerCase())
        ) {
          const href = absoluteUrl(attribs.href, baseUrl);
          if (href && !/\/comments\/feed\/?$/.test(href) && !feeds.includes(href)) feeds.push(href);
        }
        if (name === 'meta') {
          if (!ogImage && attribs.property === 'og:image') ogImage = absoluteUrl(attribs.content, baseUrl);
          if (!twitterImage && attribs.name === 'twitter:image') twitterImage = absoluteUrl(attribs.content, baseUrl);
        }
        if (name === 'title') inTitle = true;
      },
      ontext(text) {
        if (inTitle) title += text;
      },
      onclosetag(name) {
        if (name === 'title') inTitle = false;
      },
    },
    { decodeEntities: true },
  );

  parser.write(html.slice(0, MAX_HEAD_CHARS));
  parser.end();
  return { feeds, ogImage: ogImage ?? twitterImage, title: title.trim() || null };
}

const YOUTUBE_PLAYLIST_ID = /^[\w-]+$/;

const youtubeChannelFeed = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

export function directFeedUrl(input: string): string | null {
  const url = isPrivateFeedUrl(input) ? null : URL.parse(input);
  if (!url) return null;
  const host = url.hostname.replace(/^(www|m|old)\./, '');
  const path = url.pathname;

  if (host === 'youtube.com') {
    const channel = path.match(/^\/channel\/(UC[\w-]{22})/)?.[1];
    if (channel) return youtubeChannelFeed(channel);
    const list = url.searchParams.get('list');
    if (path === '/playlist' && list && YOUTUBE_PLAYLIST_ID.test(list)) {
      return `https://www.youtube.com/feeds/videos.xml?playlist_id=${list}`;
    }
  }
  if (host === 'reddit.com') {
    const listing = path.match(/^\/(r|u|user)\/[\w-]+/)?.[0];
    if (listing && !path.endsWith('.rss')) return `https://www.reddit.com${listing}/.rss`;
  }
  if (host.endsWith('.substack.com')) return `${url.origin}/feed`;
  if (host === 'substack.com') {
    const handle = path.match(/^\/@([\w-]+)/)?.[1];
    if (handle) return `https://${handle}.substack.com/feed`;
  }
  return null;
}

/** A YouTube handle page (`/@name`) has no alternate link, but its HTML names the channel; its feed is derived from that. */
function pageFeedCandidates(pageUrl: string, html: string): string[] {
  const host = new URL(pageUrl).hostname.replace(/^(www|m)\./, '');
  if (host !== 'youtube.com') return [];
  const id =
    html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ??
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1];
  return id ? [youtubeChannelFeed(id)] : [];
}

type SiteInfo = { url: string; title: string | null; ogImage: string | null };

export type Discovered = { kind: 'feed'; res: FetchResult; raw: RawFeed; site?: SiteInfo } | { kind: 'no_feed' };

export const MAX_CANDIDATES = 8;

const isHtml = (res: FetchResult) => /html/i.test(res.headers.get('content-type') ?? '');
const bodyOf = (res: FetchResult) => decodeBody(res.bytes, res.headers.get('content-type'));
const looksLikeFeed = (text: string) =>
  /^\s*(<\?xml|<rss[\s>]|<feed[\s>]|<rdf:RDF|\{)/i.test(text.replace(/^\uFEFF/, ''));

function tryParse(text: string): RawFeed | null {
  try {
    return parseFeedBody(text);
  } catch (error) {
    if (error instanceof NotAFeedError) return null;
    throw error;
  }
}

export async function discover(url: string, fetcher: Fetcher): Promise<Discovered> {
  const first = await fetcher(url);

  const text = bodyOf(first);
  if (!isHtml(first) || looksLikeFeed(text)) {
    const raw = tryParse(text);
    if (raw) return { kind: 'feed', res: first, raw };
    if (!isHtml(first)) return { kind: 'no_feed' };
  }

  const head = readHtmlHead(text, first.url);
  const origin = new URL(first.url).origin;
  const candidates = [
    ...new Set([...pageFeedCandidates(first.url, text), ...head.feeds, ...FEED_PROBES.map((path) => origin + path)]),
  ].slice(0, MAX_CANDIDATES);
  const site: SiteInfo = { url: first.url, title: head.title, ogImage: head.ogImage };

  for (const candidate of candidates) {
    try {
      const res = await fetcher(candidate);
      const body = bodyOf(res);
      if (isHtml(res) && !looksLikeFeed(body)) continue;
      const raw = tryParse(body);
      if (raw) return { kind: 'feed', res, raw, site };
    } catch (error) {
      if (error instanceof FetchError && error.reason === 'blocked') throw error;
    }
  }
  return { kind: 'no_feed' };
}

export const FRESH_MS = 15 * 60 * 1000;

/** `failed` is anything other than a fetch error, such as a database error; `detail` then carries its message. */
export type IngestErrorReason = 'invalid_url' | 'private_requires_user' | FetchErrorReason | 'failed';

export type IngestResult =
  | { result: 'found' | 'discovered'; inputKind: InputKind; feedId: string; inserted: number; isPrivate: boolean }
  | { result: 'no_feed'; inputKind: InputKind; domain: string }
  | { result: 'error'; reason: IngestErrorReason; detail?: string };

export type IngestDeps = {
  store: FeedStore;
  fetcher?: Fetcher;
  now?: () => Date;
  random?: () => number;
  userId?: string;
  isPrivate?: boolean;
};

export async function ingestUrl(input: string, deps: IngestDeps): Promise<IngestResult> {
  const { store, fetcher = safeFetch, now = () => new Date(), random = Math.random, userId } = deps;
  const typed = normalizeUrl(input);
  if (!typed) return { result: 'error', reason: 'invalid_url' };
  const requestedPrivate = Boolean(deps.isPrivate) || isPrivateFeedUrl(input) || isPrivateFeedUrl(typed);
  if (requestedPrivate && !userId) return { result: 'error', reason: 'private_requires_user' };
  const direct = requestedPrivate ? null : directFeedUrl(typed);
  const url = direct ?? typed;

  try {
    const candidate = (await store.find(url, userId)) ?? (direct ? await store.find(typed, userId) : null);
    const known = candidate && (!requestedPrivate || candidate.owner_id !== null) ? candidate : null;
    if (known) {
      const fresh = known.last_fetched_at !== null && now().getTime() - Date.parse(known.last_fetched_at) < FRESH_MS;
      const report = fresh ? null : await refreshFeed(known, { store, fetcher, now, random });
      const inputKind: InputKind = direct ? 'platform' : known.url === url ? 'feed' : 'page';
      return {
        result: 'found',
        inputKind,
        feedId: known.id,
        inserted: report?.inserted ?? 0,
        isPrivate: known.owner_id !== null,
      };
    }

    const found = await discover(url, fetcher);
    const inputKind: InputKind = direct ? 'platform' : found.kind === 'feed' && !found.site ? 'feed' : 'page';
    if (found.kind === 'no_feed') return { result: 'no_feed', inputKind, domain: new URL(typed).hostname };
    const isPrivate =
      requestedPrivate || [found.res.url, found.res.canonicalUrl, ...found.res.visited].some(isPrivateFeedUrl);
    if (isPrivate && !userId) return { result: 'error', reason: 'private_requires_user' };

    const feedUrl = found.res.canonicalUrl;
    const aliases = isPrivate
      ? []
      : [...new Set([typed, url, ...found.res.visited].map(normalizeUrl))].filter(
          (alias): alias is string => alias !== null && alias !== feedUrl,
        );
    const saved = await persistFeed(store, {
      raw: found.raw,
      res: found.res,
      feedUrl,
      firstIngest: true,
      site: found.site,
      aliases,
      ownerId: isPrivate ? (userId ?? null) : null,
      state: NEW_FEED,
      followers: 0,
      ms: 0,
      movedTo: null,
      fetchedAt: now(),
      random: random(),
    });

    return { result: 'discovered', inputKind, feedId: saved.feedId, inserted: saved.inserted, isPrivate };
  } catch (error) {
    if (error instanceof FetchError) return { result: 'error', reason: error.reason, detail: error.message };
    return { result: 'error', reason: 'failed', detail: error instanceof Error ? error.message : String(error) };
  }
}
