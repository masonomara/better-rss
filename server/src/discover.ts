import type { RawFeed } from './types.ts';
import { absoluteUrl, isPrivateFeedUrl } from './url.ts';
import { Parser } from 'htmlparser2';
import { NotAFeedError, parseFeedBody } from './parse.ts';
import { decodeBody, FetchError, type FetchResult, type Fetcher, type Validators } from './safe-fetch.ts';

const FEED_TYPES = new Set([
  'application/rss+xml',
  'application/atom+xml',
  'application/feed+json',
  'application/rdf+xml',
]);

export const FEED_PROBES = ['/feed', '/rss', '/atom.xml', '/index.xml', '/feed.xml', '/rss.xml'];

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

const CHANNEL_ID = /^UC[\w-]{22}$/;

export const youtubeChannelFeed = (channelId: string) =>
  `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

export function directFeedUrl(input: string): string | null {
  if (isPrivateFeedUrl(input)) return null;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|old)\./, '');
  const path = url.pathname;

  if (host === 'youtube.com') {
    const channel = path.match(/^\/channel\/(UC[\w-]{22})/)?.[1];
    if (channel) return youtubeChannelFeed(channel);
    const list = url.searchParams.get('list');
    if (path === '/playlist' && list) return `https://www.youtube.com/feeds/videos.xml?playlist_id=${list}`;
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

export function pageFeedCandidates(pageUrl: string, html: string): string[] {
  const host = new URL(pageUrl).hostname.replace(/^(www|m)\./, '');
  if (host !== 'youtube.com') return [];
  const id =
    html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ??
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1];
  return id && CHANNEL_ID.test(id) ? [youtubeChannelFeed(id)] : [];
}

export type SiteInfo = { url: string; title: string | null; ogImage: string | null };

export type Discovered =
  | { kind: 'feed'; res: FetchResult; raw: RawFeed; site?: SiteInfo }
  | { kind: 'not_modified'; res: FetchResult }
  | { kind: 'no_feed' };

export const MAX_CANDIDATES = 8;

const isHtml = (res: FetchResult) => /html/i.test(res.headers.get('content-type') ?? '');
const bodyOf = (res: FetchResult) => decodeBody(res.bytes, res.headers.get('content-type'));
const looksLikeFeed = (text: string) => /^\s*(<\?xml|<rss[\s>]|<feed[\s>]|<rdf:RDF|\{)/i.test(text.replace(/^﻿/, ''));

function tryParse(text: string): RawFeed | null {
  try {
    return parseFeedBody(text);
  } catch (error) {
    if (error instanceof NotAFeedError) return null;
    throw error;
  }
}

export async function discover(url: string, fetcher: Fetcher, validators?: Validators): Promise<Discovered> {
  const first = await fetcher(url, validators);
  if (first.status === 304) return { kind: 'not_modified', res: first };

  const text = bodyOf(first);
  if (!isHtml(first) || looksLikeFeed(text)) {
    const raw = tryParse(text);
    if (raw) return { kind: 'feed', res: first, raw };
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
