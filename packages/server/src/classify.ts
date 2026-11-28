import type { Json } from '@better-rss/core/database.types.ts';
import type { FeedKind } from '@better-rss/core/types.ts';
import type { ClassifyRequest, ClassifyResponse, TaggerOutput } from '@better-rss/core/topics.ts';
import { asObject, stringsOf } from '@better-rss/core/json.ts';

export type Classify = (request: ClassifyRequest) => Promise<ClassifyResponse>;

const KINDS: FeedKind[] = ['article', 'video', 'podcast', 'social'];
const isKind = (value: Json | undefined): value is FeedKind => KINDS.some((kind) => kind === value);
const textOrNull = (value: Json | undefined): string | null => (typeof value === 'string' ? value : null);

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

export function asClassifyRequest(value: Json): ClassifyRequest | null {
  const object = asObject(value);
  const feed = asObject(object?.feed);
  if (!object || !feed || typeof feed.title !== 'string' || !isKind(feed.kind)) return null;
  return {
    existing: stringsOf(object.existing),
    feed: {
      title: feed.title,
      section: textOrNull(feed.section),
      description: textOrNull(feed.description),
      site_host: textOrNull(feed.site_host),
      kind: feed.kind,
      categories: stringsOf(feed.categories),
      item_titles: stringsOf(feed.item_titles),
    },
  };
}

export function asClassifyResponse(value: Json): ClassifyResponse | null {
  const object = asObject(value);
  const guard = asObject(object?.guard);
  const tagger = object ? asTaggerOutput(object.tagger ?? null) : null;
  if (!object || !guard || typeof guard.safe !== 'boolean' || !tagger || typeof object.model !== 'string') return null;
  return { guard: { safe: guard.safe, categories: stringsOf(guard.categories) }, tagger, model: object.model };
}

export function workerClassifier(url: string, key: string): Classify {
  return async (request) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-classify-key': key },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`classify answered ${response.status}`);
    const body: Json = await response.json();
    const parsed = asClassifyResponse(body);
    if (!parsed) throw new Error('classify answered an unexpected body');
    return parsed;
  };
}
