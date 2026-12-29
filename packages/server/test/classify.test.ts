import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import type { Json } from '@better-rss/core/database.types.ts';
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
const mockAi = (guard: Response, topic: Response) => {
  mock.restoreAll();
  return mock.method(globalThis, 'fetch', async (input: string | URL | Request) =>
    String(input).endsWith(GUARD_MODEL) ? guard : topic,
  );
};
const classify = () => cloudflareClassifier('acct', 'tok')(request);

afterEach(() => {
  mock.restoreAll();
});

describe('asTaggerOutput', () => {
  it('accepts a spam flag with topics and drops malformed topics', () => {
    assert.deepStrictEqual(asTaggerOutput({ spam: true, topics: [{ name: 'A', weight: 1 }, { name: 'B' }, 'C', { weight: 1 }] }), {
      spam: true,
      topics: [{ name: 'A', weight: 1 }],
    });
  });

  for (const value of [null, 'x', [], {}, { spam: 'no', topics: [] }, { spam: false }, { spam: false, topics: 'none' }]) {
    it(`rejects ${JSON.stringify(value)}`, () => {
    assert.strictEqual(asTaggerOutput(value), null);
  });
  }
});

describe('asGuardVerdict', () => {
  const cases: [Json, { safe: boolean; categories: string[] }][] = [
    ['safe', { safe: true, categories: [] }],
    ['\n\nsafe', { safe: true, categories: [] }],
    ['unsafe\nS1, S9', { safe: false, categories: ['S1', 'S9'] }],
    [{ safe: true, categories: [] }, { safe: true, categories: [] }],
    [{ safe: false, categories: ['S1', 2] }, { safe: false, categories: ['S1'] }],
  ];
  for (const [input, expected] of cases) {
    it(`parses ${JSON.stringify(input)}`, () => {
    assert.deepStrictEqual(asGuardVerdict(input), expected);
  });
  }

  for (const value of [null, 'maybe', {}, { safe: 'yes' }]) {
    it(`rejects ${JSON.stringify(value)}`, () => {
    assert.strictEqual(asGuardVerdict(value), null);
  });
  }
});

describe('cloudflareClassifier', () => {
  it('calls both Workers AI REST endpoints with bearer auth and parses Gemma 4 choices output', async () => {
    const fetch = mockAi(
      cfOk({ response: '\n\nsafe' }),
      topicChoices(JSON.stringify({ spam: false, topics: [{ name: 'Space', weight: 0.9 }] })),
    );

    const result = await cloudflareClassifier('acct id', 'secret-token')(request);
    assert.deepStrictEqual(result, {
      guard: { safe: true, categories: [] },
      tagger: { spam: false, topics: [{ name: 'Space', weight: 0.9 }] },
      model: TOPIC_MODEL,
    });

    assert.strictEqual(fetch.mock.callCount(), 2);
    const [guardUrl, guardInit] = fetch.mock.calls[0]?.arguments ?? [];
    assert.strictEqual(guardUrl, `https://api.cloudflare.com/client/v4/accounts/acct%20id/ai/run/${GUARD_MODEL}`);
    assert.strictEqual(guardInit?.method, 'POST');
    assert.strictEqual(new Headers(guardInit?.headers).get('authorization'), 'Bearer secret-token');
    assert.strictEqual(new Headers(guardInit?.headers).get('content-type'), 'application/json');
    assert.deepStrictEqual(JSON.parse(String(guardInit?.body)), {
      messages: [{ role: 'user', content: guardPrompt(request.feed) }],
      max_tokens: 32,
      temperature: 0,
    });

    const [topicUrl, topicInit] = fetch.mock.calls[1]?.arguments ?? [];
    assert.strictEqual(topicUrl, `https://api.cloudflare.com/client/v4/accounts/acct%20id/ai/run/${TOPIC_MODEL}`);
    assert.strictEqual(topicInit?.method, 'POST');
    assert.strictEqual(new Headers(topicInit?.headers).get('authorization'), 'Bearer secret-token');
    assert.strictEqual(new Headers(topicInit?.headers).get('content-type'), 'application/json');
    assert.deepStrictEqual(JSON.parse(String(topicInit?.body)), {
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
    assert.deepStrictEqual(await classify(), {
      guard: { safe: false, categories: ['S1'] },
      tagger: { spam: true, topics: [{ name: 'Space', weight: 0.5 }] },
      model: TOPIC_MODEL,
    });

    mockAi(cfOk({ response: { safe: true, categories: [] } }), cfOk({ response: { spam: false, topics: [] } }));
    assert.deepStrictEqual(await classify(), {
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

    assert.deepStrictEqual(await classify(), {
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

    await assert.rejects(classify(), { message: `workers ai ${TOPIC_MODEL} answered 410 (5028: model deprecated)` });
  });

  it('throws with HTTP status on non-JSON error body', async () => {
    mockAi(new Response('bad gateway', { status: 502 }), topicChoices(JSON.stringify({ spam: false, topics: [] })));

    await assert.rejects(classify(), { message: `workers ai ${GUARD_MODEL} answered 502` });
  });

  it('throws when HTTP 200 has success: false or null result', async () => {
    mockAi(cfOk({ response: 'safe' }), Response.json({ success: false, errors: [{ code: 3001, message: 'rate limit' }], result: null }));
    await assert.rejects(classify(), { message: `workers ai ${TOPIC_MODEL} failed (3001: rate limit)` });

    mockAi(cfOk({ response: 'safe' }), Response.json({ success: true, errors: [], result: null }));
    await assert.rejects(classify(), { message: `workers ai ${TOPIC_MODEL} failed` });
  });

  it('throws on unreadable guard output or invalid/unparseable topic JSON', async () => {
    mockAi(cfOk({ response: 'unknown' }), topicChoices(JSON.stringify({ spam: false, topics: [] })));
    await assert.rejects(classify(), { message: `workers ai returned unreadable output for ${GUARD_MODEL}` });

    mockAi(cfOk({ response: 'safe' }), topicChoices('not json'));
    await assert.rejects(classify(), { message: `workers ai returned unreadable output for ${TOPIC_MODEL}` });

    mockAi(cfOk({ response: 'safe' }), topicChoices(JSON.stringify({ spam: 'no', topics: [] })));
    await assert.rejects(classify(), { message: `workers ai returned unreadable output for ${TOPIC_MODEL}` });
  });
});
