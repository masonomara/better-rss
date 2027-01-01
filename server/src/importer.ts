import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';
import { type IngestDeps, ingestUrl } from './ingest.ts';
import { unwrap } from './store.ts';
import { mapPool } from './util.ts';

export type QueuedImport = { id: number; user_id: string; url: string; tag: string | null };
export type ImportOutcome = 'followed' | 'no_feed' | 'error';

export type ImportStore = {
  claim(limit: number): Promise<QueuedImport[]>;
  finish(id: number, status: ImportOutcome, feedId: string | null): Promise<void>;
};

export type ImportRun = { claimed: number; followed: number; no_feed: number; errors: number };

async function importOne(
  row: QueuedImport,
  deps: IngestDeps,
): Promise<{ status: ImportOutcome; feedId: string | null }> {
  try {
    const outcome = await ingestUrl(row.url, { ...deps, userId: row.user_id });
    if (outcome.result === 'found' || outcome.result === 'discovered')
      return { status: 'followed', feedId: outcome.feedId };
    if (outcome.result === 'no_feed') return { status: 'no_feed', feedId: null };
  } catch {
    // Counted as an error below, same as an ingest that reports one.
  }
  return { status: 'error', feedId: null };
}

export type ImportOptions = { store: ImportStore; ingest: IngestDeps; limit?: number; concurrency?: number };

export async function runImports(options: ImportOptions): Promise<ImportRun> {
  const { store, ingest, limit = 10, concurrency = 2 } = options;
  const queued = await store.claim(limit);
  const run: ImportRun = { claimed: queued.length, followed: 0, no_feed: 0, errors: 0 };
  await mapPool(queued, concurrency, async (row) => {
    const { status, feedId } = await importOne(row, ingest);
    await store.finish(row.id, status, feedId);
    if (status === 'followed') run.followed++;
    else if (status === 'no_feed') run.no_feed++;
    else run.errors++;
  });
  return run;
}

export function supabaseImportStore(db: SupabaseClient<Database>): ImportStore {
  return {
    async claim(limit) {
      return unwrap(await db.rpc('claim_imports', { p_limit: limit }));
    },
    async finish(id, status, feedId) {
      unwrap(await db.rpc('finish_import', { p_id: id, p_status: status, p_feed_id: feedId ?? undefined }));
    },
  };
}
