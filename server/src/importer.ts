import { ingestUrl, type IngestDeps } from './ingest.ts';
import { mapPool } from './pool.ts';

export type QueuedImport = { id: number; user_id: string; url: string; tag: string | null };
export type ImportOutcome = 'followed' | 'no_feed' | 'error';

export type ImportStore = {
  claim(limit: number): Promise<QueuedImport[]>;
  finish(id: number, status: ImportOutcome, feedId: string | null): Promise<void>;
};

export type ImportRun = { claimed: number; followed: number; no_feed: number; errors: number };

export async function runImports(store: ImportStore, deps: IngestDeps, limit = 10, concurrency = 2): Promise<ImportRun> {
  const queued = await store.claim(limit);
  const run: ImportRun = { claimed: queued.length, followed: 0, no_feed: 0, errors: 0 };
  await mapPool(queued, concurrency, async (row) => {
    let status: ImportOutcome = 'error';
    let feedId: string | null = null;
    try {
      const outcome = await ingestUrl(row.url, { ...deps, userId: row.user_id });
      if (outcome.result === 'found' || outcome.result === 'discovered') {
        status = 'followed';
        feedId = outcome.feedId;
      } else if (outcome.result === 'no_feed') {
        status = 'no_feed';
      }
    } catch {
      status = 'error';
    }
    await store.finish(row.id, status, feedId);
    if (status === 'followed') run.followed++;
    else if (status === 'no_feed') run.no_feed++;
    else run.errors++;
  });
  return run;
}
