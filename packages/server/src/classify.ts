import type { Json } from '@better-rss/core/database.types.ts';
import { asObject, stringsOf } from '@better-rss/core/json.ts';
import {
  acceptTagging,
  guardPrompt,
  readGuard,
  TAGGING_SCHEMA,
  TAGGING_SYSTEM,
  taggingPrompt,
  type ClassifyRequest,
  type ClassifyResponse,
  type GuardVerdict,
  type TaggerOutput,
  type TaggingInput,
  type TaggingResult,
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
  if (object.response != null) return object.response;
  const content = Array.isArray(object.choices) ? asObject(asObject(object.choices[0])?.message)?.content : undefined;
  return content ?? null;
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

function errorSummary(body: Json): string {
  const errors = asObject(body)?.errors;
  const first = Array.isArray(errors) ? asObject(errors[0]) : null;
  if (!first) return '';
  const detail = [typeof first.code === 'number' ? String(first.code) : '', typeof first.message === 'string' ? first.message : '']
    .filter(Boolean)
    .join(': ');
  return detail ? ` (${detail})` : '';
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
  const suffix = errorSummary(body);
  if (!response.ok) throw new Error(`workers ai ${model} answered ${response.status}${suffix}`);
  const envelope = asObject(body);
  if (envelope?.success !== true || envelope.result == null) {
    throw new Error(`workers ai ${model} failed${suffix}`);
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

    const guard = asGuardVerdict(extractModelOutput(guardResult));
    const tagger = asTaggerOutput(parseJsonString(extractModelOutput(topicResult)));
    if (!guard) throw new Error(`workers ai returned unreadable output for ${GUARD_MODEL}`);
    if (!tagger) throw new Error(`workers ai returned unreadable output for ${TOPIC_MODEL}`);
    return { guard, tagger, model: TOPIC_MODEL };
  };
}

export type UntaggedFeed = TaggingInput & { id: string };

export type TaggerStore = {
  claim(limit: number): Promise<UntaggedFeed[]>;
  topics(): Promise<{ slug: string; name: string }[]>;
  record(feedId: string, result: TaggingResult, model: string): Promise<void>;
};

export type TagReport = { claimed: number; tagged: number; flagged: number; failed: number };

export async function tagBatch(store: TaggerStore, classify: Classify, limit: number): Promise<TagReport> {
  const feeds = await store.claim(limit);
  let existing = await store.topics();
  const report: TagReport = { claimed: feeds.length, tagged: 0, flagged: 0, failed: 0 };

  for (const { id, ...feed } of feeds) {
    try {
      const response = await classify({ feed, existing: existing.map((topic) => topic.name) });
      const result = acceptTagging(response, existing);
      await store.record(id, result, response.model);
      if (result.safety === 'ok') report.tagged++;
      else report.flagged++;
      const fresh = result.topics.filter((topic) => !existing.some((known) => known.slug === topic.slug));
      existing = [...existing, ...fresh.map(({ slug, name }) => ({ slug, name }))];
    } catch (error) {
      report.failed++;
      console.error(id, error instanceof Error ? error.message : String(error));
    }
  }
  return report;
}
