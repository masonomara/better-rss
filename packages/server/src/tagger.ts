import { acceptTagging, type TaggingInput, type TaggingResult } from '@better-rss/core/topics.ts';
import type { Classify } from './classify.ts';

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
