import { mapPool } from './pool.ts';
import { deferFeed, refreshFeed, type RefreshDeps, type RefreshReport } from './refresh.ts';
import type { DueFeed } from './store.ts';

export type BatchOptions = RefreshDeps & { hostsAtOnce?: number; budgetMs?: number; clock?: () => number };

export type BatchResult = { reports: RefreshReport[]; errors: { feedId: string; message: string }[] };

function groupByHost(feeds: DueFeed[]): DueFeed[][] {
  const groups = new Map<string, DueFeed[]>();
  for (const feed of feeds) {
    const host = new URL(feed.url).hostname;
    groups.set(host, [...(groups.get(host) ?? []), feed]);
  }
  return [...groups.values()];
}

export async function refreshBatch(feeds: DueFeed[], options: BatchOptions): Promise<BatchResult> {
  const { hostsAtOnce = 8, budgetMs = 100_000, clock = Date.now, ...deps } = options;
  const started = clock();
  const reports: RefreshReport[] = [];
  const errors: BatchResult['errors'] = [];

  await mapPool(groupByHost(feeds), hostsAtOnce, async (group) => {
    let paused = false;
    for (const feed of group) {
      if (clock() - started > budgetMs) return;
      try {
        const report: RefreshReport = paused ? await deferFeed(feed, deps) : await refreshFeed(feed, deps);
        reports.push(report);
        paused ||= report.outcome === 'throttled';
      } catch (failure) {
        errors.push({ feedId: feed.id, message: failure instanceof Error ? failure.message : String(failure) });
      }
    }
  });

  return { reports, errors };
}
