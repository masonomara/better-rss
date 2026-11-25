import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClassifyRequest, ClassifyResponse } from '@better-rss/core/topics.ts';
import { asClassifyRequest, asClassifyResponse, asTaggerOutput, workerClassifier } from '@better-rss/server/classify.ts';

const request: ClassifyRequest = {
  existing: ['Space'],
  feed: {
    title: 'Cosmos',
    section: null,
    description: 'About space',
    site_host: 'cosmos.test',
    kind: 'article',
    categories: ['Science'],
    item_titles: ['One', 'Two'],
  },
};

const response: ClassifyResponse = {
  guard: { safe: false, categories: ['S1'] },
  tagger: { spam: false, topics: [{ name: 'Space', weight: 0.9 }] },
  model: '@cf/meta/llama-3.1-8b-instruct',
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('asTaggerOutput', () => {
  it('accepts a spam flag with topics and drops malformed topics', () => {
    expect(asTaggerOutput({ spam: true, topics: [{ name: 'A', weight: 1 }, { name: 'B' }, 'C', { weight: 1 }] })).toEqual({
      spam: true,
      topics: [{ name: 'A', weight: 1 }],
    });
  });

  it.each([null, 'x', [], {}, { spam: 'no', topics: [] }, { spam: false }, { spam: false, topics: 'none' }])('rejects %j', (value) => {
    expect(asTaggerOutput(value)).toBeNull();
  });
});

describe('asClassifyRequest', () => {
  it('accepts the documented shape', () => {
    expect(asClassifyRequest(JSON.parse(JSON.stringify(request)))).toEqual(request);
  });

  it('fills the optional fields with null or empty lists', () => {
    expect(asClassifyRequest({ feed: { title: 'T', kind: 'podcast' } })).toEqual({
      existing: [],
      feed: { title: 'T', section: null, description: null, site_host: null, kind: 'podcast', categories: [], item_titles: [] },
    });
  });

  it.each([null, [], {}, { feed: {} }, { feed: { title: 'T' } }, { feed: { title: 'T', kind: 'blog' } }, { feed: { title: 5, kind: 'article' } }])(
    'rejects %j',
    (value) => {
      expect(asClassifyRequest(value)).toBeNull();
    },
  );

  it('drops non-string entries from the lists', () => {
    const parsed = asClassifyRequest({ existing: ['A', 3, null], feed: { title: 'T', kind: 'article', item_titles: ['x', 1] } });
    expect(parsed?.existing).toEqual(['A']);
    expect(parsed?.feed.item_titles).toEqual(['x']);
  });
});

describe('asClassifyResponse', () => {
  it('accepts the documented shape', () => {
    expect(asClassifyResponse(JSON.parse(JSON.stringify(response)))).toEqual(response);
  });

  it.each([
    null,
    {},
    { guard: { safe: 'yes', categories: [] }, tagger: { spam: false, topics: [] }, model: 'm' },
    { guard: { safe: true, categories: [] }, tagger: { spam: false }, model: 'm' },
    { guard: { safe: true, categories: [] }, tagger: { spam: false, topics: [] } },
  ])('rejects %j', (value) => {
    expect(asClassifyResponse(value)).toBeNull();
  });
});

describe('workerClassifier', () => {
  it('posts the request with the key and returns the parsed answer', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(response));
    const result = await workerClassifier('https://classify.test/', 'secret')(request);
    expect(result).toEqual(response);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('https://classify.test/');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('x-classify-key')).toBe('secret');
    expect(JSON.parse(String(init?.body))).toEqual(request);
  });

  it('throws on a non-2xx answer', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('no', { status: 401 }));
    await expect(workerClassifier('https://classify.test/', 'bad')(request)).rejects.toThrow('classify answered 401');
  });

  it('throws on a body that is not a ClassifyResponse', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ error: 'unreadable model output' }));
    await expect(workerClassifier('https://classify.test/', 'k')(request)).rejects.toThrow('unexpected body');
  });
});
