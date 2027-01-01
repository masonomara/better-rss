import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, relative } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

const FETCH_ALLOWLIST = [
  'packages/feeds/src/classify.ts',
  'packages/feeds/src/safe-fetch.ts',
  'supabase/functions/api/apple.ts',
].sort();

function walkTs(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkTs(full));
    // Tests mock fetch; the scan is about what ships.
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) files.push(full);
  }
  return files;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

const NETWORK_PATTERNS = [
  /(?<!async\s+)\bfetch\s*\(/,
  /(?:globalThis|window|self)\s*\.\s*fetch\b/,
  /(?:globalThis|window|self)\s*\[\s*['"]fetch['"]\s*\]/,
  /=\s*fetch\b/,
  /[(,]\s*fetch\b(?!\s*:)/,
  /from\s+['"](?:node:)?(?:https?|http2|net|tls|dgram|undici)['"]/,
  /import\s*\(\s*['"](?:node:)?(?:https?|http2|net|tls|dgram|undici)['"]/,
  /\bWebSocket\b/,
  /\bDeno\s*\.\s*connect(?:Tls)?\b/,
  /\bXMLHttpRequest\b/,
];

function extractRoutes(filePath: string): string[] {
  const code = stripComments(readFileSync(filePath, 'utf8'));
  return [...new Set([...code.matchAll(/case\s+'(\/[^']*)'\s*:/g)].map((match) => match[1] ?? '').filter(Boolean))];
}

type EdgeHandler = { default: { fetch: (req: Request) => Promise<Response> } };

async function withEdgeRuntime<T>(run: (imports: { api: EdgeHandler; worker: EdgeHandler }) => Promise<T>): Promise<T> {
  const env: Record<string, string> = {
    SUPABASE_URL: 'https://auth.test',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    WORKER_KEY: 'secret-worker-key',
  };
  const previousDeno = Reflect.get(globalThis, 'Deno');
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'jose') {
        return {
          url: 'data:text/javascript,export class SignJWT {}; export async function importPKCS8() {}',
          shortCircuit: true,
        };
      }
      if (specifier.startsWith('@better-rss/feeds/')) {
        const target = join(ROOT, 'packages/feeds/src', specifier.slice('@better-rss/feeds/'.length));
        return { url: pathToFileURL(target).href, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
  });
  Reflect.set(globalThis, 'Deno', { env: { get: (key: string) => env[key] } });
  try {
    const apiUrl = pathToFileURL(join(ROOT, 'supabase/functions/api/index.ts')).href;
    const workerUrl = pathToFileURL(join(ROOT, 'supabase/functions/worker/index.ts')).href;
    const api = (await import(apiUrl)) as EdgeHandler;
    const worker = (await import(workerUrl)) as EdgeHandler;
    return await run({ api, worker });
  } finally {
    hooks.deregister();
    if (previousDeno === undefined) Reflect.deleteProperty(globalThis, 'Deno');
    else Reflect.set(globalThis, 'Deno', previousDeno);
  }
}

async function withMockFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
  run: (calls: string[]) => Promise<void>,
): Promise<void> {
  const previousFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push(url);
    return handler(url, init);
  }) as typeof fetch;
  try {
    await run(calls);
  } finally {
    globalThis.fetch = previousFetch;
  }
}

describe('security invariants', () => {
  it('only performs network access from the exact allowlist', () => {
    const dirs = ['packages/feeds/src', 'supabase/functions'];
    const matched: string[] = [];

    for (const dir of dirs) {
      for (const file of walkTs(join(ROOT, dir))) {
        const rel = relative(ROOT, file).replace(/\\/g, '/');
        const code = stripComments(readFileSync(file, 'utf8'));
        if (NETWORK_PATTERNS.some((pattern) => pattern.test(code))) matched.push(rel);
      }
    }

    assert.deepStrictEqual(matched.sort(), FETCH_ALLOWLIST);
  });

  it('authenticates every Edge Function route with missing and invalid credentials', async () => {
    const functionsDir = join(ROOT, 'supabase/functions');
    const dirs = readdirSync(functionsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_') && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();
    assert.deepStrictEqual(dirs, ['api', 'worker']);

    const apiRoutes = extractRoutes(join(functionsDir, 'api/index.ts'));
    const workerRoutes = extractRoutes(join(functionsDir, 'worker/index.ts'));
    assert.ok(apiRoutes.length > 0);
    assert.ok(workerRoutes.length > 0);

    await withEdgeRuntime(async ({ api, worker }) => {
      for (const route of workerRoutes) {
        await withMockFetch(
          () => {
            throw new Error(`unexpected outbound request for worker ${route}`);
          },
          async (calls) => {
            const url = `https://edge.test/functions/v1/worker${route === '/' ? '' : route}`;
            const missing = await worker.default.fetch(new Request(url, { method: 'POST' }));
            assert.strictEqual(missing.status, 401, `worker ${route} missing key`);
            const wrong = await worker.default.fetch(
              new Request(url, { method: 'POST', headers: { 'x-worker-key': 'wrong' } }),
            );
            assert.strictEqual(wrong.status, 401, `worker ${route} wrong key`);
            assert.deepStrictEqual(calls, []);
          },
        );
      }

      for (const route of apiRoutes) {
        const url = `https://edge.test/functions/v1/api${route}`;
        await withMockFetch(
          () => {
            throw new Error(`unexpected outbound request for api ${route}`);
          },
          async (calls) => {
            const missing = await api.default.fetch(new Request(url, { method: 'POST' }));
            assert.strictEqual(missing.status, 401, `api ${route} missing jwt`);
            assert.deepStrictEqual(calls, []);
          },
        );

        await withMockFetch(
          (target) => {
            if (target.startsWith('https://auth.test/auth/v1/')) {
              return new Response(JSON.stringify({ msg: 'invalid' }), {
                status: 401,
                headers: { 'content-type': 'application/json' },
              });
            }
            throw new Error(`unexpected outbound request to ${target} for api ${route}`);
          },
          async (calls) => {
            const bad = await api.default.fetch(
              new Request(url, {
                method: 'POST',
                headers: { authorization: 'Bearer bad-jwt', 'content-type': 'application/json' },
                body: JSON.stringify({ url: 'https://example.com', item_id: 1, code: 'abc' }),
              }),
            );
            assert.strictEqual(bad.status, 401, `api ${route} bad jwt`);
            assert.ok(
              calls.every((target) => target.startsWith('https://auth.test/auth/v1/')),
              `api ${route} leaked call`,
            );
          },
        );
      }

      await withMockFetch(
        (target) => {
          if (target === 'https://auth.test/auth/v1/user') {
            return new Response(
              JSON.stringify({
                id: '11111111-1111-1111-1111-111111111111',
                aud: 'authenticated',
                role: 'authenticated',
                is_anonymous: true,
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            );
          }
          throw new Error(`unexpected outbound request to ${target} for /apple-token guest`);
        },
        async (calls) => {
          const guest = await api.default.fetch(
            new Request('https://edge.test/functions/v1/api/apple-token', {
              method: 'POST',
              headers: { authorization: 'Bearer guest-jwt', 'content-type': 'application/json' },
              body: JSON.stringify({ code: 'auth-code' }),
            }),
          );
          assert.strictEqual(guest.status, 401, '/apple-token must reject anonymous guest JWT');
          assert.deepStrictEqual(calls, ['https://auth.test/auth/v1/user']);
        },
      );
    });
  });

  it('rejects a project API key (well-formed JWT with no user) on every api route', async () => {
    // The anon key is a signed JWT with role "anon" and no `sub`. The auth server refuses it as a user token.
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const anonKey = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ iss: 'supabase', role: 'anon', exp: 4102444800 })}.sig`;

    const apiRoutes = extractRoutes(join(ROOT, 'supabase/functions/api/index.ts'));
    assert.ok(apiRoutes.length > 0);

    await withEdgeRuntime(async ({ api }) => {
      for (const route of apiRoutes) {
        await withMockFetch(
          (target) => {
            if (target.startsWith('https://auth.test/auth/v1/')) {
              return new Response(
                JSON.stringify({ code: 403, error_code: 'bad_jwt', msg: 'invalid claim: missing sub claim' }),
                { status: 403, headers: { 'content-type': 'application/json' } },
              );
            }
            throw new Error(`unexpected outbound request to ${target} for api ${route}`);
          },
          async (calls) => {
            const response = await api.default.fetch(
              new Request(`https://edge.test/functions/v1/api${route}`, {
                method: 'POST',
                headers: { authorization: `Bearer ${anonKey}`, 'content-type': 'application/json' },
                body: JSON.stringify({ url: 'https://example.com', item_id: 1, code: 'abc' }),
              }),
            );
            assert.strictEqual(response.status, 401, `api ${route} accepted a project API key`);
            assert.ok(
              calls.every((target) => target.startsWith('https://auth.test/auth/v1/')),
              `api ${route} leaked call`,
            );
          },
        );
      }
    });
  });

  it('answers an authenticated worker call whose job fails with a 500 that names the cause', async () => {
    await withEdgeRuntime(async ({ worker }) => {
      await withMockFetch(
        (target) => {
          if (target.startsWith('https://auth.test/rest/v1/rpc/claim_due_feeds')) {
            return new Response(
              JSON.stringify({ message: 'canceling statement due to statement timeout', code: '57014' }),
              {
                status: 500,
                headers: { 'content-type': 'application/json' },
              },
            );
          }
          throw new Error(`unexpected outbound request to ${target}`);
        },
        async () => {
          const response = await worker.default.fetch(
            new Request('https://edge.test/functions/v1/worker/refresh', {
              method: 'POST',
              headers: { 'x-worker-key': 'secret-worker-key' },
            }),
          );
          assert.strictEqual(response.status, 500);
          assert.match(await response.text(), /statement timeout \(57014\)/);
        },
      );
    });
  });
});
