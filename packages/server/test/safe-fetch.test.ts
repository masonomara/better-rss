import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FetchError, MAX_BYTES, createSafeFetch } from '@better-rss/server/safe-fetch.ts';

type Route = (url: URL, init: RequestInit | undefined) => Response | Promise<Response>;

const harness = (routes: Record<string, Route>, resolve: (host: string) => string[] = () => ['93.184.216.34']) => {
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

const redirect = (status: number, location: string): Route => () => new Response(null, { status, headers: { location } });
const ok = (body = 'ok', headers: Record<string, string> = {}): Route => () => new Response(body, { status: 200, headers });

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
    const { fetcher, calls } = harness({ 'https://evil.test/': ok() }, () => ['10.0.0.5']);
    assert.strictEqual(await reasonOf(fetcher('https://evil.test/')), 'blocked');
    assert.strictEqual(calls.length, 0);
  });

  it('blocks when any resolved address is private', async () => {
    const { fetcher } = harness({ 'https://mixed.test/': ok() }, () => ['93.184.216.34', '127.0.0.1']);
    assert.strictEqual(await reasonOf(fetcher('https://mixed.test/')), 'blocked');
  });

  it('blocks a redirect to a private IP on the second hop', async () => {
    const { fetcher, calls } = harness({
      'https://a.test/': redirect(302, 'http://169.254.169.254/latest/meta-data'),
    });
    assert.strictEqual(await reasonOf(fetcher('https://a.test/')), 'blocked');
    assert.strictEqual(calls.length, 1);
  });

  for (const url of ['https://a.test:8080/', 'ftp://a.test/', 'file:///etc/passwd']) {
    it(`blocks ${url}`, async () => {
    const { fetcher } = harness({});
    assert.strictEqual(await reasonOf(fetcher(url)), 'blocked');
  });
  }

  it('blocks literal private IPs without resolving', async () => {
    const { fetcher } = harness({});
    assert.strictEqual(await reasonOf(fetcher('http://127.0.0.1/')), 'blocked');
    assert.strictEqual(await reasonOf(fetcher('http://[::1]/')), 'blocked');
    assert.strictEqual(await reasonOf(fetcher('http://2130706433/')), 'blocked');
  });

  it('fails on unresolvable hosts', async () => {
    const { fetcher } = harness({}, () => []);
    assert.strictEqual(await reasonOf(fetcher('https://nowhere.test/')), 'network');
  });

  it('stops after five redirects', async () => {
    const routes: Record<string, Route> = {};
    for (let i = 0; i < 10; i++) routes[`https://a.test/${i}`] = redirect(302, `https://a.test/${i + 1}`);
    const { fetcher } = harness(routes);
    assert.strictEqual(await reasonOf(fetcher('https://a.test/0')), 'too_many_redirects');
  });

  it('enforces the size cap on content-length and on the streamed body', async () => {
    let cancelled = false;
    const declared = harness({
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
    const streamed = harness({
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
    const { fetcher } = harness({ 'https://a.test/': () => new Response(null, { status: 304 }) });
    const result = await fetcher('https://a.test/', { etag: '"x"' });
    assert.strictEqual(result.status, 304);
    assert.strictEqual(result.bytes.byteLength, 0);
  });

  it('tracks the permanent canonical URL and every visited hop', async () => {
    const { fetcher } = harness({
      'https://a.test/1': redirect(301, 'https://a.test/2'),
      'https://a.test/2': redirect(301, 'https://a.test/3'),
      'https://a.test/3': redirect(302, 'https://a.test/4'),
      'https://a.test/4': ok('done'),
    });
    const result = await fetcher('https://a.test/1');
    assert.strictEqual(result.canonicalUrl, 'https://a.test/3');
    assert.strictEqual(result.url, 'https://a.test/4');
    assert.deepStrictEqual(result.visited, ['https://a.test/1', 'https://a.test/2', 'https://a.test/3', 'https://a.test/4']);
  });

  it('keeps the original URL canonical when the first redirect is temporary', async () => {
    const { fetcher } = harness({
      'https://a.test/1': redirect(302, 'https://a.test/2'),
      'https://a.test/2': redirect(301, 'https://a.test/3'),
      'https://a.test/3': ok(),
    });
    assert.strictEqual((await fetcher('https://a.test/1')).canonicalUrl, 'https://a.test/1');
  });

  it('sends conditional headers and the bot user agent', async () => {
    const { fetcher, calls } = harness({ 'https://a.test/': ok() });
    await fetcher('https://a.test/', { etag: '"abc"', lastModified: 'Mon, 01 Jan 2024 00:00:00 GMT' });
    const headers = calls[0]?.headers;
    assert.strictEqual(headers?.get('if-none-match'), '"abc"');
    assert.strictEqual(headers?.get('if-modified-since'), 'Mon, 01 Jan 2024 00:00:00 GMT');
    assert.match(headers?.get('user-agent') ?? '', /^BetterRSS\//);
  });

  it('reports HTTP errors with their status', async () => {
    const { fetcher } = harness({ 'https://a.test/': () => new Response('nope', { status: 404 }) });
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
