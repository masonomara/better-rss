import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';
import { track } from '../lib/analytics.ts';
import { asImportResult, asImportStatus, type FollowedFeed, type ImportResult, type TagRow } from '../lib/api.ts';
import { device } from '../lib/device.ts';
import { readOpml, writeOpml } from '../lib/opml-format.ts';
import { supabase } from '../lib/supabase.ts';
import { followsKey } from './follows.ts';
import { tagsKey } from './tags.ts';

const importStatusKey = ['import', 'status'] as const;

async function importOpmlText(xml: string): Promise<ImportResult> {
  const feeds = readOpml(xml);
  if (feeds.length === 0) throw new Error('No feeds in that file.');
  const { data, error } = await supabase.rpc('import_opml', {
    p_feeds: feeds.map((feed) => ({ url: feed.url, title: feed.title, tag: feed.group })),
  });
  if (error) throw error;
  const result = asImportResult(data);
  track('opml_import', { feeds: feeds.length, followed: result.followed, queued: result.queued });
  return result;
}

export async function pickAndImport(): Promise<ImportResult | null> {
  const xml = await device.pickText(['opml', 'xml']);
  return xml === null ? null : importOpmlText(xml);
}

export async function importFromFile(url: string): Promise<ImportResult | null> {
  const xml = await device.readText(url);
  return xml === null ? null : importOpmlText(xml);
}

export async function exportOpml(follows: readonly FollowedFeed[], tags: readonly TagRow[]): Promise<void> {
  const tagsOf = (feedId: string) => tags.filter((tag) => tag.feed_ids.includes(feedId)).map((tag) => tag.name);
  const xml = writeOpml(
    follows.map((feed) => ({ title: feed.title, url: feed.url, site_url: feed.site_url, tags: tagsOf(feed.id) })),
    new Date(),
  );
  await device.shareFile('Better RSS.opml', xml);
  track('opml_export', { feeds: follows.length });
}

export function useImportStatus(enabled: boolean) {
  return useQuery({
    queryKey: importStatusKey,
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_import_status');
      if (error) throw error;
      const row = data[0];
      return row ? asImportStatus(row) : { queued: 0, followed: 0, no_feed: 0, failed: 0, unresolved: [] };
    },
    refetchInterval: (query) => ((query.state.data?.queued ?? 0) > 0 ? 10_000 : false),
  });
}

export async function dismissImportReport(): Promise<void> {
  await supabase.rpc('dismiss_import_report');
}

/** Refetches what an import adds to: follows, tags and the timeline. */
export const refreshImported = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: followsKey }),
    queryClient.invalidateQueries({ queryKey: tagsKey }),
    queryClient.invalidateQueries({ queryKey: ['timeline'] }),
  ]);

export function useRefreshAfterImport() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([refreshImported(queryClient), queryClient.invalidateQueries({ queryKey: importStatusKey })]);
}

/** Runs an import, then refreshes and reports how many feeds it followed, or why it failed. A cancelled pick does nothing. */
export async function importAndReport(
  load: () => Promise<ImportResult | null>,
  refresh: () => Promise<unknown>,
): Promise<void> {
  try {
    const result = await load();
    if (!result) return;
    await refresh();
    Alert.alert(
      `Following ${result.followed}`,
      result.queued > 0 ? `Adding ${result.queued} more in the background.` : undefined,
    );
  } catch (error) {
    Alert.alert(
      'Could not import',
      error instanceof Error && error.message ? error.message : 'Something went wrong. Try again.',
    );
  }
}
