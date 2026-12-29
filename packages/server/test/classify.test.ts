import { afterEach, describe, expect, it, vi } from 'vitest';
import { guardPrompt, TAGGING_SCHEMA, TAGGING_SYSTEM, taggingPrompt, type ClassifyRequest } from '@better-rss/core/topics.ts';
import {
  asGuardVerdict,
  asTaggerOutput,
  cloudflareClassifier,
  GUARD_MODEL,
  TOPIC_MODEL,
} from '@better-rss/server/classify.ts';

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

const cfOk = (result: object) => Response.json({ result, success: true, errors: [], messages: [] });
const topicChoices = (content: string) => cfOk({ choices: [{ message: { role: 'assistant', content } }] });
const mockAi = (guard: Response, topic: Response) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (String(input).endsWith(GUARD_MODEL) ? guard : topic));
const classify = () => cloudflareClassifier('acct', 'tok')(request);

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

describe('asGuardVerdict', () => {
  it.each([
    ['safe', { safe: true, categories: [] }],
    ['\n\nsafe', { safe: true, categories: [] }],
    ['unsafe\nS1, S9', { safe: false, categories: ['S1', 'S9'] }],
    [{ safe: true, categories: [] }, { safe: true, categories: [] }],
    [{ safe: false, categories: ['S1', 2] }, { safe: false, categories: ['S1'] }],
  ])('parses %j', (input, expected) => {
    expect(asGuardVerdict(input)).toEqual(expected);
  });

  it.each([null, 'maybe', {}, { safe: 'yes' }])('rejects %j', (value) => {
    expect(asGuardVerdict(value)).toBeNull();
  });
});

describe('cloudflareClassifier', () => {
  it('calls both Workers AI REST endpoints with bearer auth and parses Gemma 4 choices output', async () => {
    const fetch = mockAi(
      cfOk({ response: '\n\nsafe' }),
      topicChoices(JSON.stringify({ spam: false, topics: [{ name: 'Space', weight: 0.9 }] })),
    );

    const result = await cloudflareClassifier('acct id', 'secret-token')(request);
    expect(result).toEqual({
      guard: { safe: true, categories: [] },
      tagger: { spam: false, topics: [{ name: 'Space', weight: 0.9 }] },
      model: TOPIC_MODEL,
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    const [guardUrl, guardInit] = fetch.mock.calls[0] ?? [];
    expect(guardUrl).toBe(`https://api.cloudflare.com/client/v4/accounts/acct%20id/ai/run/${GUARD_MODEL}`);
    expect(guardInit?.method).toBe('POST');
    expect(new Headers(guardInit?.headers).get('authorization')).toBe('Bearer secret-token');
    expect(new Headers(guardInit?.headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(String(guardInit?.body))).toEqual({
      messages: [{ role: 'user', content: guardPrompt(request.feed) }],
      max_tokens: 32,
      temperature: 0,
    });

    const [topicUrl, topicInit] = fetch.mock.calls[1] ?? [];
    expect(topicUrl).toBe(`https://api.cloudflare.com/client/v4/accounts/acct%20id/ai/run/${TOPIC_MODEL}`);
    expect(topicInit?.method).toBe('POST');
    expect(new Headers(topicInit?.headers).get('authorization')).toBe('Bearer secret-token');
    expect(new Headers(topicInit?.headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(String(topicInit?.body))).toEqual({
      messages: [
        { role: 'system', content: TAGGING_SYSTEM },
        { role: 'user', content: taggingPrompt(request.feed, request.existing) },
      ],
      response_format: { type: 'json_schema', json_schema: TAGGING_SCHEMA },
      chat_template_kwargs: { enable_thinking: false },
      max_tokens: 400,
      temperature: 0,
    });
  });

  it('parses unsafe guard text and legacy result.response objects for both models', async () => {
    mockAi(cfOk({ response: 'unsafe\nS1' }), cfOk({ response: { spam: true, topics: [{ name: 'Space', weight: 0.5 }] } }));
    expect(await classify()).toEqual({
      guard: { safe: false, categories: ['S1'] },
      tagger: { spam: true, topics: [{ name: 'Space', weight: 0.5 }] },
      model: TOPIC_MODEL,
    });

    mockAi(cfOk({ response: { safe: true, categories: [] } }), cfOk({ response: { spam: false, topics: [] } }));
    expect(await classify()).toEqual({
      guard: { safe: true, categories: [] },
      tagger: { spam: false, topics: [] },
      model: TOPIC_MODEL,
    });
  });

  it('falls through to result.choices when result.response is null', async () => {
    mockAi(
      cfOk({ response: 'safe' }),
      cfOk({
        response: null,
        choices: [{ message: { content: JSON.stringify({ spam: false, topics: [{ name: 'Space', weight: 0.8 }] }) } }],
      }),
    );

    expect(await classify()).toEqual({
      guard: { safe: true, categories: [] },
      tagger: { spam: false, topics: [{ name: 'Space', weight: 0.8 }] },
      model: TOPIC_MODEL,
    });
  });

  it('throws with status and Cloudflare error code/message on non-2xx JSON response', async () => {
    mockAi(
      cfOk({ response: 'safe' }),
      Response.json({ success: false, errors: [{ code: 5028, message: 'model deprecated' }], result: null }, { status: 410 }),
    );

    await expect(classify()).rejects.toThrow(`workers ai ${TOPIC_MODEL} answered 410 (5028: model deprecated)`);
  });

  it('throws with HTTP status on non-JSON error body', async () => {
    mockAi(new Response('bad gateway', { status: 502 }), topicChoices(JSON.stringify({ spam: false, topics: [] })));

    await expect(classify()).rejects.toThrow(`workers ai ${GUARD_MODEL} answered 502`);
  });

  it('throws when HTTP 200 has success: false or null result', async () => {
    mockAi(cfOk({ response: 'safe' }), Response.json({ success: false, errors: [{ code: 3001, message: 'rate limit' }], result: null }));
    await expect(classify()).rejects.toThrow(`workers ai ${TOPIC_MODEL} failed (3001: rate limit)`);

    mockAi(cfOk({ response: 'safe' }), Response.json({ success: true, errors: [], result: null }));
    await expect(classify()).rejects.toThrow(`workers ai ${TOPIC_MODEL} failed`);
  });

  it('throws on unreadable guard output or invalid/unparseable topic JSON', async () => {
    mockAi(cfOk({ response: 'unknown' }), topicChoices(JSON.stringify({ spam: false, topics: [] })));
    await expect(classify()).rejects.toThrow(`workers ai returned unreadable output for ${GUARD_MODEL}`);

    mockAi(cfOk({ response: 'safe' }), topicChoices('not json'));
    await expect(classify()).rejects.toThrow(`workers ai returned unreadable output for ${TOPIC_MODEL}`);

    mockAi(cfOk({ response: 'safe' }), topicChoices(JSON.stringify({ spam: 'no', topics: [] })));
    await expect(classify()).rejects.toThrow(`workers ai returned unreadable output for ${TOPIC_MODEL}`);
  });
});
