import type { Json } from '@better-rss/core/database.types.ts';
import { asObject, stringsOf } from '@better-rss/core/json.ts';
import {
  guardPrompt,
  readGuard,
  TAGGING_SCHEMA,
  TAGGING_SYSTEM,
  taggingPrompt,
  type ClassifyRequest,
  type ClassifyResponse,
  type GuardVerdict,
  type TaggerOutput,
} from '@better-rss/core/topics.ts';

export type Classify = (request: ClassifyRequest) => Promise<ClassifyResponse>;

export const GUARD_MODEL = '@cf/meta/llama-guard-3-8b';
export const TOPIC_MODEL = '@cf/google/gemma-4-26b-a4b-it';

const CF_API = 'https://api.cloudflare.com/client/v4/accounts';

type AiMessage = { role: 'system' | 'user'; content: string };

type AiRequest = {
  messages: AiMessage[];
  max_tokens: number;
  temperature: number;
  response_format?: { type: 'json_schema'; json_schema: typeof TAGGING_SCHEMA };
  chat_template_kwargs?: { enable_thinking: boolean };
};

export function asTaggerOutput(value: Json): TaggerOutput | null {
  const object = asObject(value);
  if (!object || typeof object.spam !== 'boolean' || !Array.isArray(object.topics)) return null;
  const topics = object.topics.flatMap((entry) => {
    const topic = asObject(entry);
    return topic && typeof topic.name === 'string' && typeof topic.weight === 'number'
      ? [{ name: topic.name, weight: topic.weight }]
      : [];
  });
  return { spam: object.spam, topics };
}

export function asGuardVerdict(value: Json): GuardVerdict | null {
  if (typeof value === 'string') return readGuard(value);
  const object = asObject(value);
  if (!object || typeof object.safe !== 'boolean') return null;
  return { safe: object.safe, categories: stringsOf(object.categories) };
}

function extractModelOutput(result: Json): Json | null {
  const object = asObject(result);
  if (!object) return null;
  if (object.response !== undefined && object.response !== null) return object.response;
  if (Array.isArray(object.choices)) {
    const first = asObject(object.choices[0]);
    const message = asObject(first?.message);
    if (message?.content !== undefined) return message.content;
  }
  return null;
}

function parseJsonString(value: Json): Json | null {
  if (typeof value !== 'string') return value;
  try {
    const parsed: Json = JSON.parse(value);
    return parsed;
  } catch {
    return null;
  }
}

function errorSummary(body: Json | null): string {
  const errors = asObject(body)?.errors;
  const first = Array.isArray(errors) ? asObject(errors[0]) : null;
  if (!first) return '';
  const code = typeof first.code === 'number' ? String(first.code) : '';
  const message = typeof first.message === 'string' ? first.message : '';
  return [code, message].filter(Boolean).join(': ');
}

async function runWorkersAi(accountId: string, apiToken: string, model: string, payload: AiRequest): Promise<Json> {
  const url = `${CF_API}/${encodeURIComponent(accountId)}/ai/run/${model}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiToken}` },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30_000),
  });
  const body: Json = await response.json().catch(() => null);
  const detail = errorSummary(body);
  if (!response.ok) throw new Error(`workers ai ${model} answered ${response.status}${detail ? ` (${detail})` : ''}`);
  const envelope = asObject(body);
  if (!envelope || envelope.success !== true || envelope.result === undefined || envelope.result === null) {
    throw new Error(`workers ai ${model} failed${detail ? ` (${detail})` : ''}`);
  }
  return envelope.result;
}

export function cloudflareClassifier(accountId: string, apiToken: string): Classify {
  return async (request) => {
    const [guardResult, topicResult] = await Promise.all([
      runWorkersAi(accountId, apiToken, GUARD_MODEL, {
        messages: [{ role: 'user', content: guardPrompt(request.feed) }],
        max_tokens: 32,
        temperature: 0,
      }),
      runWorkersAi(accountId, apiToken, TOPIC_MODEL, {
        messages: [
          { role: 'system', content: TAGGING_SYSTEM },
          { role: 'user', content: taggingPrompt(request.feed, request.existing) },
        ],
        response_format: { type: 'json_schema', json_schema: TAGGING_SCHEMA },
        chat_template_kwargs: { enable_thinking: false },
        max_tokens: 400,
        temperature: 0,
      }),
    ]);

    const guardRaw = extractModelOutput(guardResult);
    const topicRaw = extractModelOutput(topicResult);
    const guard = guardRaw === null ? null : asGuardVerdict(guardRaw);
    const topicJson = topicRaw === null ? null : parseJsonString(topicRaw);
    const tagger = topicJson === null ? null : asTaggerOutput(topicJson);
    if (!guard) throw new Error(`workers ai returned unreadable output for ${GUARD_MODEL}`);
    if (!tagger) throw new Error(`workers ai returned unreadable output for ${TOPIC_MODEL}`);
    return { guard, tagger, model: TOPIC_MODEL };
  };
}
