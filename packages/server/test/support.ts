import { readFileSync } from 'node:fs';
import { FetchError, type FetchResult, type Fetcher, type Validators } from '@better-rss/server/safe-fetch.ts';

export type Route = {
  body?: string | Uint8Array;
  type?: string;
  status?: number;
  etag?: string;
  lastModified?: string;
  error?: FetchError;
  canonical?: string;
};

export const fixture = (path: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`../../core/fixtures/${path}`, import.meta.url)));

export type FixtureFetcher = Fetcher & { calls: string[]; validators: (Validators | undefined)[] };

export function fixtureFetcher(routes: Record<string, Route>): FixtureFetcher {
  const calls: string[] = [];
  const validators: (Validators | undefined)[] = [];
  const fetcher: Fetcher = async (url, sent) => {
    calls.push(url);
    validators.push(sent);
    const route = routes[url];
    if (!route) throw new FetchError('http', 'HTTP 404', 404);
    if (route.error) throw route.error;
    const headers = new Headers({ 'content-type': route.type ?? 'text/html' });
    if (route.etag) headers.set('etag', route.etag);
    if (route.lastModified) headers.set('last-modified', route.lastModified);
    const matches = route.etag !== undefined && sent?.etag === route.etag;
    const body = typeof route.body === 'string' ? new TextEncoder().encode(route.body) : (route.body ?? new Uint8Array());
    const result: FetchResult = {
      status: matches ? 304 : (route.status ?? 200),
      url,
      canonicalUrl: route.canonical ?? url,
      visited: [url],
      headers,
      bytes: matches ? new Uint8Array() : body,
    };
    return result;
  };
  return Object.assign(fetcher, { calls, validators });
}
