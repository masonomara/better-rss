import { decodeBody } from '@better-rss/core/encoding.ts';
import { FEED_PROBES, readHtmlHead } from '@better-rss/core/html-head.ts';
import { NotAFeedError, parseFeedBody } from '@better-rss/core/parse.ts';
import { pageFeedCandidates } from '@better-rss/core/platforms.ts';
import type { RawFeed } from '@better-rss/core/types.ts';
import { FetchError, type FetchResult, type Fetcher, type Validators } from './safe-fetch.ts';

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
