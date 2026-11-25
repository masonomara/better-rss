import type { Json } from '@better-rss/core/database.types.ts';
import {
  guardPrompt,
  readGuard,
  TAGGING_SCHEMA,
  TAGGING_SYSTEM,
  taggingPrompt,
  type ClassifyResponse,
  type GuardVerdict,
} from '@better-rss/core/topics.ts';
import { asClassifyRequest, asTaggerOutput } from '@better-rss/server/classify.ts';

const GUARD_MODEL = '@cf/meta/llama-guard-3-8b';
const TOPIC_MODEL = '@cf/meta/llama-3.1-8b-instruct-fp8-fast';

type Env = { AI: Ai; CLASSIFY_KEY: string };

type GuardResponse = string | { safe?: boolean; categories?: string[] } | undefined;

function guardVerdict(response: GuardResponse): GuardVerdict | null {
  if (typeof response === 'string') return readGuard(response);
  if (response?.safe === undefined) return null;
  return { safe: response.safe, categories: response.categories ?? [] };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST' || request.headers.get('x-classify-key') !== env.CLASSIFY_KEY) {
      return new Response('unauthorized', { status: 401 });
    }
    const input = asClassifyRequest(await request.json<Json>());
    if (!input) return new Response('bad request', { status: 400 });

    try {
      const [guard, topics] = await Promise.all([
        env.AI.run(GUARD_MODEL, {
          messages: [{ role: 'user', content: guardPrompt(input.feed) }],
          max_tokens: 32,
          temperature: 0,
        }),
        env.AI.run(TOPIC_MODEL, {
          messages: [
            { role: 'system', content: TAGGING_SYSTEM },
            { role: 'user', content: taggingPrompt(input.feed, input.existing) },
          ],
          response_format: { type: 'json_schema', json_schema: TAGGING_SCHEMA },
          max_tokens: 400,
          temperature: 0,
        }),
      ]);
      const verdict = guardVerdict(guard.response);
      const answer: Json = JSON.parse(JSON.stringify(topics.response ?? null));
      const tagger = asTaggerOutput(answer);
      if (!verdict || !tagger) return Response.json({ error: 'unreadable model output' }, { status: 502 });
      const body: ClassifyResponse = { guard: verdict, tagger, model: TOPIC_MODEL };
      return Response.json(body);
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 502 });
    }
  },
} satisfies ExportedHandler<Env>;
