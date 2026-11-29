import { parseIsoDuration, youtubeVideoId } from '@better-rss/core/duration.ts';
import type { Json } from '@better-rss/core/database.types.ts';
import { asObject } from '@better-rss/core/json.ts';
import { FetchError, type Fetcher } from './safe-fetch.ts';

export type VideoRow = { id: number; url: string };
export type DurationRow = { id: number; duration_s: number };

export type DurationStore = {
  missing(limit: number): Promise<VideoRow[]>;
  record(rows: DurationRow[]): Promise<void>;
};

const API = 'https://www.googleapis.com/youtube/v3/videos';
export const VIDEOS_PER_CALL = 50;

function parseItems(bytes: Uint8Array): Json[] {
  try {
    const body: Json = JSON.parse(new TextDecoder().decode(bytes));
    const items = asObject(body)?.items;
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function fetchDurations(rows: readonly VideoRow[], key: string, fetcher: Fetcher): Promise<DurationRow[]> {
  const byVideo = new Map<string, number[]>();
  for (const row of rows) {
    const video = youtubeVideoId(row.url);
    if (video) byVideo.set(video, [...(byVideo.get(video) ?? []), row.id]);
  }
  const found = new Map<number, number>();
  if (byVideo.size > 0) {
    const ids = [...byVideo.keys()].slice(0, VIDEOS_PER_CALL).join(',');
    const response = await fetcher(`${API}?part=contentDetails&maxResults=${VIDEOS_PER_CALL}&id=${ids}&key=${encodeURIComponent(key)}`);
    for (const entry of parseItems(response.bytes)) {
      const item = asObject(entry);
      const details = asObject(item?.contentDetails);
      const itemIds = typeof item?.id === 'string' ? byVideo.get(item.id) : undefined;
      const seconds = typeof details?.duration === 'string' ? parseIsoDuration(details.duration) : null;
      if (itemIds && seconds !== null) for (const id of itemIds) found.set(id, seconds);
    }
  }
  return rows.map((row) => ({ id: row.id, duration_s: found.get(row.id) ?? 0 }));
}

export type DurationRun = { filled: number; error: string | null };

export async function fillDurations(store: DurationStore, key: string, fetcher: Fetcher): Promise<DurationRun> {
  const rows = await store.missing(VIDEOS_PER_CALL);
  if (rows.length === 0) return { filled: 0, error: null };
  try {
    const durations = await fetchDurations(rows, key, fetcher);
    await store.record(durations);
    return { filled: durations.filter((row) => row.duration_s > 0).length, error: null };
  } catch (error) {
    if (error instanceof FetchError) return { filled: 0, error: error.status ? `youtube HTTP ${error.status}` : `youtube ${error.reason}` };
    return { filled: 0, error: 'youtube request failed' };
  }
}
