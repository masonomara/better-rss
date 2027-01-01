import { lookup } from 'node:dns/promises';

const V4_BLOCKED: [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

const isV4 = (ip: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip);
const v4Number = (ip: string) => ip.split('.').reduce((n, octet) => n * 256 + Number(octet), 0);

function inRange(ip: string, [base, bits]: [string, number]): boolean {
  const size = 2 ** (32 - bits);
  return Math.floor(v4Number(ip) / size) === Math.floor(v4Number(base) / size);
}

function v6Groups(ip: string): number[] | null {
  let text = ip.toLowerCase().split('%')[0] ?? '';
  const tail = text.match(/(\d{1,3}(?:\.\d{1,3}){3})$/)?.[1];
  if (tail) {
    const n = v4Number(tail);
    text = `${text.slice(0, -tail.length)}${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const [head = '', rest] = halves;
  const headGroups = head ? head.split(':') : [];
  const tailGroups = rest ? rest.split(':') : [];
  const fill = halves.length === 2 ? 8 - headGroups.length - tailGroups.length : 0;
  const groups = [...headGroups, ...Array<string>(Math.max(fill, 0)).fill('0'), ...tailGroups].map((g) =>
    /^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : Number.NaN,
  );
  return groups.length === 8 && groups.every((g) => g >= 0 && g <= 0xffff) ? groups : null;
}

export function isPublicAddress(ip: string): boolean {
  if (isV4(ip))
    return ip.split('.').every((octet) => Number(octet) <= 255) && !V4_BLOCKED.some((range) => inRange(ip, range));

  const groups = v6Groups(ip);
  if (!groups) return false;
  const [a = 0, b = 0] = groups;
  // ::/96 covers the unspecified address, loopback and the deprecated IPv4-compatible range; none is a public host.
  if (groups.slice(0, 6).every((g) => g === 0)) return false;
  if ((a & 0xfe00) === 0xfc00 || (a & 0xffc0) === 0xfe80 || (a & 0xffc0) === 0xfec0) return false;
  if ((a & 0xff00) === 0xff00) return false;
  if (a === 0x2001 && b === 0x0db8) return false;

  // Mapped, NAT64 and 6to4 addresses carry an IPv4 address; judge that address instead.
  const mapped = groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff;
  const nat64 = a === 0x64 && b === 0xff9b && groups.slice(2, 6).every((g) => g === 0);
  const embedded = mapped || nat64 ? 6 : a === 0x2002 ? 1 : -1;
  if (embedded >= 0) {
    const high = groups[embedded] ?? 0;
    const low = groups[embedded + 1] ?? 0;
    return isPublicAddress(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
  }
  return true;
}

export const MAX_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TOTAL_TIMEOUT_MS = 20_000;
const USER_AGENT = 'BetterRSS/1.0 (+https://betterrss.app/contact)';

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

export type Validators = { etag?: string | null; lastModified?: string | null; accept?: string };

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
export const ACCEPT_HTML = 'text/html, application/xhtml+xml;q=0.9, */*;q=0.8';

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
        const headers: Record<string, string> = { 'user-agent': USER_AGENT, accept: validators.accept ?? ACCEPT };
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
        const notModified = response.status === 304;
        if (!response.ok && !notModified) {
          await response.body?.cancel();
          throw new FetchError('http', `HTTP ${response.status}`, response.status, response.headers.get('retry-after'));
        }
        const bytes = notModified ? new Uint8Array() : await readCapped(response);
        return {
          status: response.status,
          url: url.toString(),
          canonicalUrl: canonical,
          visited,
          headers: response.headers,
          bytes,
        };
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

export function decodeBody(bytes: Uint8Array, contentType: string | null): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  const label =
    contentType?.match(/charset=["']?([\w-]+)/i)?.[1] ??
    head.match(/<\?xml[^>]*encoding=["']([\w-]+)["']/i)?.[1] ??
    head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ??
    'utf-8';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

export function maxAgeSeconds(cacheControl: string | null): number | null {
  const match = cacheControl?.match(/(?:^|,)\s*max-age=(\d+)/i);
  return match?.[1] ? Number(match[1]) : null;
}

export function retryAfterSeconds(value: string | null, now: Date): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? null : Math.max(0, Math.round((at - now.getTime()) / 1000));
}
