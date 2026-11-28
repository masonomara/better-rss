import { describe, expect, it } from 'vitest';
import { fetchDurations, fillDurations, type DurationRow, type DurationStore } from '@better-rss/server/durations.ts';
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
    return { status: 200, url, canonicalUrl: url, visited: [url], headers: new Headers(), bytes: new TextEncoder().encode(body) };
  };
}

describe('fetchDurations', () => {
  it('maps found videos and writes 0 for the rest', async () => {
    const calls: string[] = [];
    const body = JSON.stringify({ items: [{ id: 'aaa', contentDetails: { duration: 'PT4M13S' } }] });
    expect(await fetchDurations(rows, KEY, apiFetcher(body, calls))).toEqual([
      { id: 1, duration_s: 253 },
      { id: 2, duration_s: 0 },
      { id: 3, duration_s: 0 },
    ]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('id=aaa,bbb');
  });

  it('treats bad JSON as nothing found', async () => {
    expect((await fetchDurations(rows, KEY, apiFetcher('not json'))).map((row) => row.duration_s)).toEqual([0, 0, 0]);
  });

  it('makes no call when nothing is a YouTube video', async () => {
    const calls: string[] = [];
    await fetchDurations([{ id: 9, url: 'https://example.com/' }], KEY, apiFetcher('{}', calls));
    expect(calls).toEqual([]);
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
    expect(await fillDurations(store(recorded), KEY, apiFetcher(body))).toEqual({ filled: 1, error: null });
    expect(recorded).toHaveLength(1);
  });

  it('reports a failure without the key and records nothing', async () => {
    const recorded: DurationRow[][] = [];
    const failing: Fetcher = async (url) => {
      throw new FetchError('network', `error sending request for url (${url})`);
    };
    const run = await fillDurations(store(recorded), KEY, failing);
    expect(run).toEqual({ filled: 0, error: 'youtube network' });
    expect(JSON.stringify(run)).not.toContain(KEY);
    expect(recorded).toEqual([]);
  });
});
