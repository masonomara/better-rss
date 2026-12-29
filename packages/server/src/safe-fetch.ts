import { lookup } from 'node:dns/promises';
import { isPublicAddress } from './net.ts';

export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_REDIRECTS = 5;
export const TOTAL_TIMEOUT_MS = 20_000;
export const USER_AGENT = 'BetterRSS/1.0 (+https://betterrss.app/contact)';

export type FetchErrorReason = 'blocked' | 'too_large' | 'too_many_redirects' | 'timeout' | 'network' | 'http';

export class FetchError extends Error {
  reason: FetchErrorReason;
  status?: number;
  retryAfter?: string | null;

  constructor(reason: FetchErrorReason, message?: string, status?: number, retryAfter?: string | null) {
    super(message ?? reason);
    this.reason = reason;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export type Validators = { etag?: string | null; lastModified?: string | null };

export type FetchResult = {
  status: number;
  url: string;
  canonicalUrl: string;
  visited: string[];
  headers: Headers;
  bytes: Uint8Array;
};

export type Fetcher = (url: string, validators?: Validators) => Promise<FetchResult>;

export type FetchDeps = {
  resolve: (host: string) => Promise<string[]>;
  fetch: typeof fetch;
  timeoutMs: number;
};

const defaultDeps: FetchDeps = {
  resolve: async (host) => (await lookup(host, { all: true })).map((entry) => entry.address),
  fetch: (input, init) => fetch(input, init),
  timeoutMs: TOTAL_TIMEOUT_MS,
};

const ACCEPT =
  'application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, text/html;q=0.8, */*;q=0.5';

async function readCapped(response: Response): Promise<Uint8Array> {
  if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) {
    await response.body?.cancel();
    throw new FetchError('too_large');
  }
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new FetchError('too_large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function createSafeFetch(overrides: Partial<FetchDeps> = {}): Fetcher {
  const deps = { ...defaultDeps, ...overrides };

  async function assertPublic(url: URL): Promise<void> {
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new FetchError('blocked', 'scheme');
    if (url.port && url.port !== '80' && url.port !== '443') throw new FetchError('blocked', 'port');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const literal = /^[\d.]+$|:/.test(host);
    const addresses = literal ? [host] : await deps.resolve(host).catch(() => []);
    if (addresses.length === 0) throw new FetchError('network', 'dns');
    if (!addresses.every(isPublicAddress)) throw new FetchError('blocked', 'address');
  }

  return async (input, validators = {}) => {
    const signal = AbortSignal.timeout(deps.timeoutMs);
    let url: URL;
    try {
      url = new URL(input);
    } catch {
      throw new FetchError('blocked', 'url');
    }
    let canonical = url.toString();
    let permanent = true;
    const visited: string[] = [];

    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        await assertPublic(url);
        visited.push(url.toString());
        const headers: Record<string, string> = { 'user-agent': USER_AGENT, accept: ACCEPT };
        if (validators.etag) headers['if-none-match'] = validators.etag;
        if (validators.lastModified) headers['if-modified-since'] = validators.lastModified;

        const response = await deps.fetch(url, { redirect: 'manual', signal, headers });
        const location = response.headers.get('location');
        if (response.status >= 300 && response.status < 400 && response.status !== 304 && location) {
          await response.body?.cancel();
          url = new URL(location, url);
          permanent &&= response.status === 301 || response.status === 308;
          if (permanent) canonical = url.toString();
          continue;
        }
        if (response.status === 304) {
          return { status: 304, url: url.toString(), canonicalUrl: canonical, visited, headers: response.headers, bytes: new Uint8Array() };
        }
        if (!response.ok) {
          await response.body?.cancel();
          throw new FetchError('http', `HTTP ${response.status}`, response.status, response.headers.get('retry-after'));
        }
        const bytes = await readCapped(response);
        return { status: response.status, url: url.toString(), canonicalUrl: canonical, visited, headers: response.headers, bytes };
      }
      throw new FetchError('too_many_redirects');
    } catch (error) {
      if (error instanceof FetchError) throw error;
      if (signal.aborted) throw new FetchError('timeout');
      throw new FetchError('network', error instanceof Error ? error.message : String(error));
    }
  };
}

export const safeFetch: Fetcher = createSafeFetch();
