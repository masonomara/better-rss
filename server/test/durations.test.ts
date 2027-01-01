import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type DurationRow, type DurationStore, fetchDurations, fillDurations } from '@better-rss/server/durations.ts';
import { FetchError, type Fetcher } from '@better-rss/server/safe-fetch.ts';

const KEY = 'secret-key';
const rows = [
  { id: 1, url: 'https://www.youtube.com/watch?v=aaa' },
  { id: 2, url: 'https://www.youtube.com/watch?v=bbb' },
  { id: 3, url: 'https://example.com/not-youtube' },
];

function apiFetcher(body: string, calls: string[] = []): Fetcher {
  return async (url) => {
    calls.push(url);
    return {
      status: 200,
      url,
      canonicalUrl: url,
      visited: [url],
      headers: new Headers(),
      bytes: new TextEncoder().encode(body),
    };
  };
}

describe('fetchDurations', () => {
  it('maps found videos and writes 0 for the rest', async () => {
    const calls: string[] = [];
    const body = JSON.stringify({ items: [{ id: 'aaa', contentDetails: { duration: 'PT4M13S' } }] });
    assert.deepStrictEqual(await fetchDurations(rows, KEY, apiFetcher(body, calls)), [
      { id: 1, duration_s: 253 },
      { id: 2, duration_s: 0 },
      { id: 3, duration_s: 0 },
    ]);
    assert.strictEqual(calls.length, 1);
    assert.ok(calls[0]?.includes('id=aaa,bbb'));
  });

  it('treats bad JSON as nothing found', async () => {
    assert.deepStrictEqual(
      (await fetchDurations(rows, KEY, apiFetcher('not json'))).map((row) => row.duration_s),
      [0, 0, 0],
    );
  });

  it('makes no call when nothing is a YouTube video', async () => {
    const calls: string[] = [];
    await fetchDurations([{ id: 9, url: 'https://example.com/' }], KEY, apiFetcher('{}', calls));
    assert.deepStrictEqual(calls, []);
  });
});

describe('fillDurations', () => {
  const store = (recorded: DurationRow[][]): DurationStore => ({
    missing: async () => rows,
    record: async (filled) => {
      recorded.push(filled);
    },
  });

  it('records the batch', async () => {
    const recorded: DurationRow[][] = [];
    const body = JSON.stringify({ items: [{ id: 'bbb', contentDetails: { duration: 'PT1M' } }] });
    assert.deepStrictEqual(await fillDurations({ store: store(recorded), key: KEY, fetcher: apiFetcher(body) }), {
      filled: 1,
      error: null,
    });
    assert.strictEqual(recorded.length, 1);
  });

  it('reports a failure without the key and records nothing', async () => {
    const recorded: DurationRow[][] = [];
    const failing: Fetcher = async (url) => {
      throw new FetchError('network', `error sending request for url (${url})`);
    };
    const run = await fillDurations({ store: store(recorded), key: KEY, fetcher: failing });
    assert.deepStrictEqual(run, { filled: 0, error: 'youtube network' });
    assert.ok(!JSON.stringify(run).includes(KEY));
    assert.deepStrictEqual(recorded, []);
  });
});
