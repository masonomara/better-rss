import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACCEPT_HTML,
  createSafeFetch,
  decodeBody,
  FetchError,
  isPublicAddress,
  MAX_BYTES,
  maxAgeSeconds,
  retryAfterSeconds,
} from '@better-rss/server/safe-fetch.ts';

type Route = (url: URL, init: RequestInit | undefined) => Response | Promise<Response>;

const stubNetwork = (routes: Record<string, Route>, resolve: (host: string) => string[] = () => ['93.184.216.34']) => {
  const calls: { url: string; headers: Headers }[] = [];
  const fetcher = createSafeFetch({
    resolve: async (host) => resolve(host),
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      calls.push({ url: url.toString(), headers: new Headers(init?.headers) });
      const route = routes[url.toString()];
      if (!route) throw new Error(`no route ${url}`);
      return route(url, init);
    },
  });
  return { fetcher, calls };
};

const redirect =
  (status: number, location: string): Route =>
  () =>
    new Response(null, { status, headers: { location } });
const ok =
  (body = 'ok', headers: Record<string, string> = {}): Route =>
  () =>
    new Response(body, { status: 200, headers });

const reasonOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof FetchError) return error.reason;
    throw error;
  }
  return 'no error';
};

describe('safeFetch', () => {
  it('blocks a name that resolves to a private address', async () => {
    const { fetcher, calls } = stubNetwork({ 'https://evil.test/': ok() }, () => ['10.0.0.5']);
    assert.strictEqual(await reasonOf(fetcher('https://evil.test/')), 'blocked');
    assert.strictEqual(calls.length, 0);
  });

  it('blocks when any resolved address is private', async () => {
    const { fetcher } = stubNetwork({ 'https://mixed.test/': ok() }, () => ['93.184.216.34', '127.0.0.1']);
    assert.strictEqual(await reasonOf(fetcher('https://mixed.test/')), 'blocked');
  });

  it('blocks a redirect to a private IP on the second hop', async () => {
    const { fetcher, calls } = stubNetwork({
      'https://a.test/': redirect(302, 'http://169.254.169.254/latest/meta-data'),
    });
    assert.strictEqual(await reasonOf(fetcher('https://a.test/')), 'blocked');
    assert.strictEqual(calls.length, 1);
  });

  for (const url of ['https://a.test:8080/', 'ftp://a.test/', 'file:///etc/passwd']) {
    it(`blocks ${url}`, async () => {
      const { fetcher } = stubNetwork({});
      assert.strictEqual(await reasonOf(fetcher(url)), 'blocked');
    });
  }

  it('blocks literal private IPs without resolving', async () => {
    const { fetcher } = stubNetwork({});
    assert.strictEqual(await reasonOf(fetcher('http://127.0.0.1/')), 'blocked');
    assert.strictEqual(await reasonOf(fetcher('http://[::1]/')), 'blocked');
    assert.strictEqual(await reasonOf(fetcher('http://2130706433/')), 'blocked');
  });

  // The URL parser rewrites these to a canonical literal, so each one must still be caught before any request is made.
  for (const url of [
    'http://0x7f.0.0.1/',
    'http://0177.0.0.1/',
    'http://127.1/',
    'http://0/',
    'http://127.0.0.1./',
    'http://user:pw@127.0.0.1/',
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:a9fe:a9fe]/',
    'http://[0:0:0:0:0:0:0:1]/',
    'http://[::127.0.0.1]/',
    'http://[2002:7f00:1::]/',
    'http://[fec0::1]/',
  ]) {
    it(`blocks the literal spelling ${url} before any request`, async () => {
      const { fetcher, calls } = stubNetwork({});
      assert.strictEqual(await reasonOf(fetcher(url)), 'blocked');
      assert.strictEqual(calls.length, 0);
    });
  }

  for (const status of [301, 302, 303, 307, 308]) {
    it(`blocks a ${status} redirect to a private address`, async () => {
      const { fetcher, calls } = stubNetwork({ 'https://a.test/': redirect(status, 'http://127.0.0.1/') });
      assert.strictEqual(await reasonOf(fetcher('https://a.test/')), 'blocked');
      assert.strictEqual(calls.length, 1);
    });
  }

  for (const target of [
    'http://[::1]/',
    'http://[::ffff:10.0.0.1]/',
    'file:///etc/passwd',
    'ftp://a.test/',
    'https://a.test:8080/',
    '//127.0.0.1/',
  ]) {
    it(`blocks a redirect to ${target}`, async () => {
      const { fetcher, calls } = stubNetwork({ 'https://a.test/': redirect(302, target) });
      assert.strictEqual(await reasonOf(fetcher('https://a.test/')), 'blocked');
      assert.strictEqual(calls.length, 1);
    });
  }

  it('blocks a redirect to a hostname that resolves to a private address', async () => {
    const { fetcher, calls } = stubNetwork({ 'https://a.test/': redirect(302, 'https://internal.test/') }, (host) =>
      host === 'internal.test' ? ['10.0.0.5'] : ['93.184.216.34'],
    );
    assert.strictEqual(await reasonOf(fetcher('https://a.test/')), 'blocked');
    assert.strictEqual(calls.length, 1);
  });

  it('blocks a name that resolves to a private IPv6 address, mapped or not', async () => {
    for (const address of ['::ffff:10.0.0.1', 'fd00::1', '::1']) {
      const { fetcher, calls } = stubNetwork({ 'https://v6.test/': ok() }, () => [address]);
      assert.strictEqual(await reasonOf(fetcher('https://v6.test/')), 'blocked');
      assert.strictEqual(calls.length, 0);
    }
  });

  it('blocks when a public IPv6 address is mixed with a private one', async () => {
    const { fetcher } = stubNetwork({ 'https://mixed6.test/': ok() }, () => ['2606:4700::1111', 'fd00::1']);
    assert.strictEqual(await reasonOf(fetcher('https://mixed6.test/')), 'blocked');
  });

  it('treats a resolver that throws as a network failure, never as allowed', async () => {
    const fetcher = createSafeFetch({
      resolve: async () => {
        throw new Error('SERVFAIL');
      },
      fetch: async () => new Response('should not be reached'),
    });
    assert.strictEqual(await reasonOf(fetcher('https://a.test/')), 'network');
  });

  it('fails on unresolvable hosts', async () => {
    const { fetcher } = stubNetwork({}, () => []);
    assert.strictEqual(await reasonOf(fetcher('https://nowhere.test/')), 'network');
  });

  it('stops after five redirects', async () => {
    const routes: Record<string, Route> = {};
    for (let i = 0; i < 10; i++) routes[`https://a.test/${i}`] = redirect(302, `https://a.test/${i + 1}`);
    const { fetcher } = stubNetwork(routes);
    assert.strictEqual(await reasonOf(fetcher('https://a.test/0')), 'too_many_redirects');
  });

  it('enforces the size cap on content-length and on the streamed body', async () => {
    let cancelled = false;
    const declared = stubNetwork({
      'https://a.test/': () =>
        new Response(
          new ReadableStream<Uint8Array>({
            cancel() {
              cancelled = true;
            },
          }),
          { status: 200, headers: { 'content-length': String(MAX_BYTES + 1) } },
        ),
    });
    assert.strictEqual(await reasonOf(declared.fetcher('https://a.test/')), 'too_large');
    assert.strictEqual(cancelled, true);

    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const streamed = stubNetwork({
      'https://b.test/': () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              if (sent++ > 12) controller.close();
              else controller.enqueue(chunk);
            },
          }),
          { status: 200 },
        ),
    });
    assert.strictEqual(await reasonOf(streamed.fetcher('https://b.test/')), 'too_large');
    assert.ok(sent < 14);
  });

  it('returns empty bytes on 304', async () => {
    const { fetcher } = stubNetwork({ 'https://a.test/': () => new Response(null, { status: 304 }) });
    const result = await fetcher('https://a.test/', { etag: '"x"' });
    assert.strictEqual(result.status, 304);
    assert.strictEqual(result.bytes.byteLength, 0);
  });

  it('tracks the permanent canonical URL and every visited hop', async () => {
    const { fetcher } = stubNetwork({
      'https://a.test/1': redirect(301, 'https://a.test/2'),
      'https://a.test/2': redirect(301, 'https://a.test/3'),
      'https://a.test/3': redirect(302, 'https://a.test/4'),
      'https://a.test/4': ok('done'),
    });
    const result = await fetcher('https://a.test/1');
    assert.strictEqual(result.canonicalUrl, 'https://a.test/3');
    assert.strictEqual(result.url, 'https://a.test/4');
    assert.deepStrictEqual(result.visited, [
      'https://a.test/1',
      'https://a.test/2',
      'https://a.test/3',
      'https://a.test/4',
    ]);
  });

  it('keeps the original URL canonical when the first redirect is temporary', async () => {
    const { fetcher } = stubNetwork({
      'https://a.test/1': redirect(302, 'https://a.test/2'),
      'https://a.test/2': redirect(301, 'https://a.test/3'),
      'https://a.test/3': ok(),
    });
    assert.strictEqual((await fetcher('https://a.test/1')).canonicalUrl, 'https://a.test/1');
  });

  it('sends conditional headers and the bot user agent', async () => {
    const { fetcher, calls } = stubNetwork({ 'https://a.test/': ok() });
    await fetcher('https://a.test/', { etag: '"abc"', lastModified: 'Mon, 01 Jan 2024 00:00:00 GMT' });
    const headers = calls[0]?.headers;
    assert.strictEqual(headers?.get('if-none-match'), '"abc"');
    assert.strictEqual(headers?.get('if-modified-since'), 'Mon, 01 Jan 2024 00:00:00 GMT');
    assert.match(headers?.get('user-agent') ?? '', /^BetterRSS\//);
  });

  it('allows callers to override the Accept header', async () => {
    const { fetcher, calls } = stubNetwork({ 'https://a.test/': ok() });
    await fetcher('https://a.test/', { accept: ACCEPT_HTML });
    assert.strictEqual(calls[0]?.headers.get('accept'), ACCEPT_HTML);
  });

  it('reports HTTP errors with their status', async () => {
    const { fetcher } = stubNetwork({ 'https://a.test/': () => new Response('nope', { status: 404 }) });
    await assert.rejects(fetcher('https://a.test/'), { reason: 'http', status: 404 });
  });

  it('maps an aborted request to timeout', async () => {
    const fetcher = createSafeFetch({
      resolve: async () => ['93.184.216.34'],
      timeoutMs: 20,
      fetch: (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'TimeoutError')));
        }),
    });
    assert.strictEqual(await reasonOf(fetcher('https://a.test/')), 'timeout');
  });
});

describe('decodeBody', () => {
  const bytes = (...values: number[]) => new Uint8Array(values);
  const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

  it('honors the Content-Type charset', () => {
    assert.strictEqual(decodeBody(bytes(0xe9), 'text/xml; charset=ISO-8859-1'), 'é');
  });
  it('honors the XML declaration', () => {
    const body = bytes(...ascii('<?xml version="1.0" encoding="ISO-8859-1"?><t>'), 0xe9, ...ascii('</t>'));
    assert.ok(decodeBody(body, null).includes('<t>é</t>'));
  });
  it('honors a meta charset', () => {
    const body = bytes(...ascii('<html><meta charset="windows-1252"><p>'), 0x93, ...ascii('</p>'));
    assert.ok(decodeBody(body, 'text/html').includes('“'));
  });
  it('defaults to UTF-8 and keeps multibyte characters', () => {
    assert.strictEqual(decodeBody(new TextEncoder().encode('é—'), null), 'é—');
  });
  it('falls back to UTF-8 for an unknown label', () => {
    assert.strictEqual(decodeBody(new TextEncoder().encode('abc'), 'text/xml; charset=nonsense-9'), 'abc');
  });
});

describe('maxAgeSeconds', () => {
  it('reads max-age among other directives', () => {
    assert.strictEqual(maxAgeSeconds('public, max-age=600'), 600);
    assert.strictEqual(maxAgeSeconds('max-age=60, must-revalidate'), 60);
    assert.strictEqual(maxAgeSeconds('public, s-maxage=900, max-age=30'), 30);
  });
  it('is null without max-age', () => {
    assert.strictEqual(maxAgeSeconds('no-cache'), null);
    assert.strictEqual(maxAgeSeconds('s-maxage=900'), null);
    assert.strictEqual(maxAgeSeconds(null), null);
  });
});

describe('retryAfterSeconds', () => {
  const now = new Date('2026-11-23T12:00:00Z');
  it('reads seconds', () => assert.strictEqual(retryAfterSeconds('120', now), 120));
  it('reads an HTTP date', () => assert.strictEqual(retryAfterSeconds('Mon, 23 Nov 2026 12:05:00 GMT', now), 300));
  it('clamps a date in the past to zero', () =>
    assert.strictEqual(retryAfterSeconds('Mon, 23 Nov 2026 11:00:00 GMT', now), 0));
  it('is null for garbage or nothing', () => {
    assert.strictEqual(retryAfterSeconds('soon', now), null);
    assert.strictEqual(retryAfterSeconds(null, now), null);
    assert.strictEqual(retryAfterSeconds('', now), null);
  });
});

describe('isPublicAddress', () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.2.3',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '64:ff9b::a00:1',
    'fd00::1',
    'fe80::1',
    'ff02::1',
    '2001:db8::1',
    '999.1.1.1',
    'not-an-ip',
    '',
  ]) {
    it(`blocks ${ip}`, () => {
      assert.strictEqual(isPublicAddress(ip), false);
    });
  }

  for (const ip of [
    '93.184.216.34',
    '8.8.8.8',
    '172.32.0.1',
    '172.15.255.255',
    '2606:4700::1111',
    '2a00:1450:4001:81b::200e',
  ]) {
    it(`allows ${ip}`, () => {
      assert.strictEqual(isPublicAddress(ip), true);
    });
  }

  it('allows a mapped public IPv4 address', () => {
    assert.strictEqual(isPublicAddress('::ffff:8.8.8.8'), true);
  });
});

describe('isPublicAddress range edges', () => {
  // Last blocked address of a range, or the first one past it, so an off-by-one in a prefix length fails here.
  for (const ip of [
    '100.127.255.255',
    '127.255.255.255',
    '169.254.0.0',
    '192.0.0.1',
    '192.0.2.1',
    '198.18.0.0',
    '198.19.255.255',
    '198.51.100.1',
    '203.0.113.1',
    '239.255.255.255',
    '240.0.0.1',
  ]) {
    it(`blocks IPv4 edge ${ip}`, () => assert.strictEqual(isPublicAddress(ip), false));
  }

  for (const ip of [
    '100.63.255.255',
    '100.128.0.0',
    '169.253.255.255',
    '198.17.255.255',
    '198.20.0.0',
    '223.255.255.255',
  ]) {
    it(`allows IPv4 just outside a blocked range ${ip}`, () => assert.strictEqual(isPublicAddress(ip), true));
  }
});

describe('isPublicAddress IPv6 spellings', () => {
  for (const ip of [
    'fc00::1',
    'fdff:ffff::1',
    'febf::1',
    'FE80::1',
    'fe80::1%eth0',
    'ff00::',
    '0:0:0:0:0:0:0:1',
    '0000:0000:0000:0000:0000:ffff:7f00:0001',
    '::ffff:10.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:0:0',
    '64:ff9b::7f00:1',
    '64:ff9b::127.0.0.1',
    // Deprecated IPv4-compatible form, even when the embedded address would be public.
    '::7f00:1',
    '::127.0.0.1',
    '::808:808',
    // 6to4 wrapping a private, loopback or link-local IPv4 address.
    '2002:7f00:1::',
    '2002:a00:1::',
    '2002:a9fe:a9fe::',
    // Deprecated site-local range.
    'fec0::1',
    'feff::1',
  ]) {
    it(`blocks ${ip}`, () => assert.strictEqual(isPublicAddress(ip), false));
  }

  for (const ip of ['fbff::1', '64:ff9b::808:808', '2002:808:808::']) {
    it(`allows ${ip}`, () => assert.strictEqual(isPublicAddress(ip), true));
  }
});

describe('isPublicAddress malformed input fails closed', () => {
  for (const ip of [
    '1.2.3',
    '1.2.3.4.5',
    '12345::1',
    ':::',
    '::g',
    '1:2:3:4:5:6:7:8:9',
    '::ffff:999.1.1.1',
    '1::2::3',
    '1::2::',
    '::1::',
  ]) {
    it(`rejects ${ip}`, () => assert.strictEqual(isPublicAddress(ip), false));
  }
});
