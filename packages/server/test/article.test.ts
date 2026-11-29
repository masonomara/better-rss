import { describe, expect, it } from 'vitest';
import { FAILED_TTL_MS, readArticle, type ArticleSource, type ArticleStore, type ExtractionRecord } from '@better-rss/server/article.ts';
import { FetchError } from '@better-rss/server/safe-fetch.ts';
import { fixtureFetcher } from './support.ts';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const URL_A = 'https://pub.test/a';
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const page = `<!doctype html><html><head><title>A</title></head><body><nav><a href="/">Home</a></nav>
<article><h1>A</h1>${Array.from({ length: 8 }, () => `<p>${words(60)}</p>`).join('')}</article></body></html>`;

function fakeStore(source: Partial<ArticleSource> | null, allowed = true) {
  const records: ExtractionRecord[] = [];
  const store: ArticleStore = {
    source: async () =>
      source === null ? null : { url: URL_A, kind: 'article', contentHtml: '<p>short</p>', mode: 'auto', cached: null, ...source },
    allow: async () => allowed,
    record: async (_id, result) => {
      records.push(result);
    },
  };
  return { store, records };
}

const read = (store: ArticleStore, routes: Parameters<typeof fixtureFetcher>[0] = {}) =>
  readArticle(1, 'user', null, { store, fetcher: fixtureFetcher(routes), now: () => NOW });

describe('readArticle', () => {
  it('extracts a short-feed article and records it', async () => {
    const { store, records } = fakeStore({});
    const result = await read(store, { [URL_A]: { body: page } });
    expect(result.source).toBe('extracted');
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ ok: true });
    expect(records[0]?.words).toBeGreaterThan(300);
  });

  it('serves a cached extraction without fetching', async () => {
    const { store, records } = fakeStore({ cached: { ok: true, html: '<p>cached</p>', words: 800, score: 0.9, at: new Date(NOW).toISOString() } });
    const fetcher = fixtureFetcher({});
    const result = await readArticle(1, 'user', null, { store, fetcher, now: () => NOW });
    expect(result).toEqual({ source: 'extracted', html: '<p>cached</p>', score: 0.9 });
    expect(fetcher.calls).toEqual([]);
    expect(records).toEqual([]);
  });

  it('trusts a cached failure for a day, then tries again', async () => {
    const at = new Date(NOW - 1000).toISOString();
    const cached = { ok: false, html: null, words: 0, score: 0, at };
    const recent = fakeStore({ cached });
    expect(await read(recent.store, { [URL_A]: { body: page } })).toEqual({ source: 'browser', reason: 'unreachable' });
    expect(recent.records).toEqual([]);
    const stale = fakeStore({ cached: { ...cached, at: new Date(NOW - FAILED_TTL_MS).toISOString() } });
    expect((await read(stale.store, { [URL_A]: { body: page } })).source).toBe('extracted');
  });

  it('uses long feed text without extracting', async () => {
    const html = `<p>${words(200)}</p>`;
    const { store, records } = fakeStore({ contentHtml: html });
    expect(await read(store)).toEqual({ source: 'feed', html, score: null });
    expect(records).toEqual([]);
  });

  it('obeys a browser site rule', async () => {
    const { store } = fakeStore({ mode: 'browser', contentHtml: `<p>${words(300)}</p>` });
    expect(await read(store)).toEqual({ source: 'browser', reason: 'site_rule' });
  });

  it('never extracts under a feed rule', async () => {
    const html = `<p>${words(60)}</p>`;
    const { store, records } = fakeStore({ mode: 'feed', contentHtml: html });
    expect(await read(store, { [URL_A]: { body: page } })).toEqual({ source: 'feed', html, score: null });
    expect(records).toEqual([]);
  });

  it('records a blocked page as a failure and opens the browser', async () => {
    const { store, records } = fakeStore({});
    const result = await read(store, { [URL_A]: { error: new FetchError('http', 'HTTP 403', 403) } });
    expect(result).toEqual({ source: 'browser', reason: 'unreachable' });
    expect(records[0]).toMatchObject({ ok: false, reason: 'http_403' });
  });

  it('falls back to feed text when rate limited, else says so', async () => {
    const html = `<p>${words(60)}</p>`;
    expect(await read(fakeStore({ contentHtml: html }, false).store)).toEqual({ source: 'feed', html, score: null });
    expect(await read(fakeStore({}, false).store)).toEqual({ source: 'browser', reason: 'rate_limited' });
  });

  it('opens videos and missing items in the browser', async () => {
    expect(await read(fakeStore({ kind: 'video' }).store)).toEqual({ source: 'browser', reason: 'no_content' });
    expect(await read(fakeStore(null).store)).toEqual({ source: 'browser', reason: 'no_content' });
  });
});
