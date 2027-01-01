import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import {
  type ArticleSource,
  type ArticleStore,
  type ExtractionRecord,
  FAILED_TTL_MS,
  readArticle,
} from '@better-rss/server/article.ts';
import { ACCEPT_HTML, FetchError } from '@better-rss/server/safe-fetch.ts';
import { fixtureFetcher } from './support.ts';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const URL_A = 'https://pub.test/a';
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const page = `<!doctype html><html><head><title>A</title></head><body><nav><a href="/">Home</a></nav>
<article><h1>A</h1>${Array.from({ length: 8 }, () => `<p>${words(60)}</p>`).join('')}</article></body></html>`;

function fakeStore(source: Partial<ArticleSource> | null, allowed = true) {
  const records: ExtractionRecord[] = [];
  const sourceCalls: { itemId: number; userId: string }[] = [];
  const store: ArticleStore = {
    source: async (itemId, userId) => {
      sourceCalls.push({ itemId, userId });
      return source === null
        ? null
        : { url: URL_A, kind: 'article', contentHtml: '<p>short</p>', mode: 'auto', cached: null, ...source };
    },
    allow: async () => allowed,
    record: async (_id, result) => {
      records.push(result);
    },
  };
  return { store, records, sourceCalls };
}

const read = (store: ArticleStore, routes: Parameters<typeof fixtureFetcher>[0] = {}) =>
  readArticle(1, 'user', null, { store, fetcher: fixtureFetcher(routes), now: () => new Date(NOW) });

describe('readArticle', () => {
  it('extracts a short-feed article and records it', async () => {
    const { store, records } = fakeStore({});
    const result = await read(store, { [URL_A]: { body: page } });
    assert.strictEqual(result.source, 'extracted');
    assert.strictEqual(records.length, 1);
    assert.partialDeepStrictEqual(records[0], { ok: true });
    assert.ok((records[0]?.words ?? 0) > 300);
  });

  it('records and returns a hostile page clean', async () => {
    const hostile = page.replace(
      '</article>',
      '<p><img src="/x.png" onerror="steal()"> <a href="javascript:alert(1)">bad link</a> <a href="vbscript:x">worse link</a></p><script>alert(2)</script><iframe src="https://evil.test/x"></iframe></article>',
    );
    // Defuddle strips the script, onerror and javascript: itself; only the sanitizer drops vbscript: and the iframe.
    const { store, records } = fakeStore({});
    const result = await read(store, { [URL_A]: { body: hostile } });
    assert.ok(result.source === 'extracted');
    for (const html of [result.html, records[0]?.html ?? '']) {
      assert.match(html, /bad link/);
      assert.doesNotMatch(html, /<script|onerror|javascript:|vbscript:|evil\.test/i);
    }
  });

  it('makes no global fetch for an x.com status page', async () => {
    const url = 'https://x.com/someone/status/1234567890';
    const global = mock.method(globalThis, 'fetch', async () => new Response('', { status: 404 }));
    try {
      const { store } = fakeStore({ url });
      await read(store, { [url]: { body: '<!doctype html><html><head><title>X</title></head><body></body></html>' } });
      assert.strictEqual(global.mock.callCount(), 0);
    } finally {
      global.mock.restore();
    }
  });

  it('fetches only through the injected fetcher, with no global fetch', async () => {
    const withMedia = page.replace(
      '</article>',
      '<p><img src="https://cdn.test/a.png"> <a href="https://other.test/x">link</a></p></article>',
    );
    const global = mock.method(globalThis, 'fetch', async () => new Response('', { status: 404 }));
    try {
      const { store } = fakeStore({});
      const fetcher = fixtureFetcher({ [URL_A]: { body: withMedia } });
      const result = await readArticle(1, 'user', null, { store, fetcher, now: () => new Date(NOW) });
      assert.strictEqual(result.source, 'extracted');
      assert.deepStrictEqual(fetcher.calls, [URL_A]);
      assert.strictEqual(global.mock.callCount(), 0);
    } finally {
      global.mock.restore();
    }
  });

  it('serves a cached extraction without fetching', async () => {
    const { store, records } = fakeStore({
      cached: { ok: true, html: '<p>cached</p>', words: 800, score: 0.9, at: new Date(NOW).toISOString() },
    });
    const fetcher = fixtureFetcher({});
    const result = await readArticle(1, 'user', null, { store, fetcher, now: () => new Date(NOW) });
    assert.deepStrictEqual(result, { source: 'extracted', html: '<p>cached</p>', score: 0.9 });
    assert.deepStrictEqual(fetcher.calls, []);
    assert.deepStrictEqual(records, []);
  });

  it('trusts a cached failure for a day, then tries again', async () => {
    const at = new Date(NOW - 1000).toISOString();
    const cached = { ok: false, html: null, words: 0, score: 0, at };
    const recent = fakeStore({ cached });
    assert.deepStrictEqual(await read(recent.store, { [URL_A]: { body: page } }), {
      source: 'browser',
      reason: 'unreachable',
    });
    assert.deepStrictEqual(recent.records, []);
    const stale = fakeStore({ cached: { ...cached, at: new Date(NOW - FAILED_TTL_MS).toISOString() } });
    assert.strictEqual((await read(stale.store, { [URL_A]: { body: page } })).source, 'extracted');
  });

  it('uses long feed text without extracting', async () => {
    const html = `<p>${words(200)}</p>`;
    const { store, records } = fakeStore({ contentHtml: html });
    assert.deepStrictEqual(await read(store), { source: 'feed', html, score: null });
    assert.deepStrictEqual(records, []);
  });

  it('obeys a browser site rule', async () => {
    const { store } = fakeStore({ mode: 'browser', contentHtml: `<p>${words(300)}</p>` });
    assert.deepStrictEqual(await read(store), { source: 'browser', reason: 'site_rule' });
  });

  it('never extracts under a feed rule', async () => {
    const html = `<p>${words(60)}</p>`;
    const { store, records } = fakeStore({ mode: 'feed', contentHtml: html });
    assert.deepStrictEqual(await read(store, { [URL_A]: { body: page } }), { source: 'feed', html, score: null });
    assert.deepStrictEqual(records, []);
  });

  it('records a blocked page as a failure and opens the browser', async () => {
    const { store, records } = fakeStore({});
    const result = await read(store, { [URL_A]: { error: new FetchError('http', 'HTTP 403', 403) } });
    assert.deepStrictEqual(result, { source: 'browser', reason: 'unreachable' });
    assert.partialDeepStrictEqual(records[0], { ok: false, reason: 'http_403' });
  });

  it('falls back to feed text when rate limited, else says so', async () => {
    const html = `<p>${words(60)}</p>`;
    const fetcher = fixtureFetcher({ [URL_A]: { body: page } });
    const limited = (source: Partial<ArticleSource>) =>
      readArticle(1, 'user', null, { store: fakeStore(source, false).store, fetcher, now: () => new Date(NOW) });
    assert.deepStrictEqual(await limited({ contentHtml: html }), { source: 'feed', html, score: null });
    assert.deepStrictEqual(await limited({}), { source: 'browser', reason: 'rate_limited' });
    assert.deepStrictEqual(fetcher.calls, []);
  });

  it('opens videos and missing items in the browser', async () => {
    assert.deepStrictEqual(await read(fakeStore({ kind: 'video' }).store), { source: 'browser', reason: 'no_content' });
    assert.deepStrictEqual(await read(fakeStore(null).store), { source: 'browser', reason: 'no_content' });
  });

  it('requests HTML pages with ACCEPT_HTML', async () => {
    const { store } = fakeStore({});
    const fetcher = fixtureFetcher({ [URL_A]: { body: page } });
    await readArticle(1, 'user', null, { store, fetcher, now: () => new Date(NOW) });
    assert.deepStrictEqual(fetcher.validators, [{ accept: ACCEPT_HTML }]);
  });

  it('keeps a short complete feed post in Reader when extraction is not meaningfully longer', async () => {
    const shortFeed = `<p>${words(34)}</p>`;
    const { store } = fakeStore({
      contentHtml: shortFeed,
      cached: { ok: true, html: `<p>${words(25)}</p>`, words: 25, score: 0.08, at: new Date(NOW).toISOString() },
    });
    assert.deepStrictEqual(await read(store), { source: 'feed', html: shortFeed, score: 0.08 });
  });

  it('accepts a clean short extracted article and rejects a high-link-density one', async () => {
    const clean = fakeStore({
      contentHtml: '<p>Comments</p>',
      cached: {
        ok: true,
        html: `<p>${words(90)}</p>`,
        words: 90,
        score: (90 / 300) * 0.9,
        at: new Date(NOW).toISOString(),
      },
    });
    assert.strictEqual((await read(clean.store)).source, 'extracted');

    const noisy = fakeStore({
      contentHtml: '<p>Comments</p>',
      cached: {
        ok: true,
        html: `<p>${words(90)}</p>`,
        words: 90,
        score: (90 / 300) * 0.4,
        at: new Date(NOW).toISOString(),
      },
    });
    assert.deepStrictEqual(await read(noisy.store), { source: 'browser', reason: 'unreachable' });
  });

  it('honors feed mode for any non-empty feed text', async () => {
    const shortFeed = `<p>${words(20)}</p>`;
    const { store, records } = fakeStore({ mode: 'feed', contentHtml: shortFeed });
    assert.deepStrictEqual(await read(store, { [URL_A]: { body: page } }), {
      source: 'feed',
      html: shortFeed,
      score: null,
    });
    assert.deepStrictEqual(records, []);
  });

  it('strips a long figcaption that repeats the body, and keeps a long caption of its own', async () => {
    const read = async (body: string) => {
      const { store } = fakeStore({});
      const fetcher = fixtureFetcher({ [URL_A]: { body } });
      const result = await readArticle(1, 'user', null, { store, fetcher, now: () => new Date(NOW) });
      assert.strictEqual(result.source, 'extracted');
      return result.html;
    };
    const page = (
      caption: string,
      body: string,
    ) => `<!doctype html><html><head><title>Ghost</title></head><body><article>
      <figure><img src="https://pub.test/hero.jpg"><figcaption>${caption}</figcaption></figure>
      <p>${body}</p><p>${words(200).replaceAll('word', 'more')}</p>
    </article></body></html>`;

    const duplicated = words(100);
    assert.doesNotMatch(await read(page(duplicated, duplicated)), /<figcaption/i);
    assert.match(await read(page(words(90).replaceAll('word', 'caption'), words(120))), /<figcaption/i);
  });

  it('forwards userId to store.source for private-feed authorization', async () => {
    const { store, sourceCalls } = fakeStore({ contentHtml: `<p>${words(200)}</p>` });
    await readArticle(42, 'caller-user-id', null, { store, fetcher: fixtureFetcher({}), now: () => new Date(NOW) });
    assert.deepStrictEqual(sourceCalls, [{ itemId: 42, userId: 'caller-user-id' }]);
  });
});
