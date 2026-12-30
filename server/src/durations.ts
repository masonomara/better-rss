import type { Json } from './database.types.ts';
import { asObject } from './json.ts';
import { FetchError, type Fetcher } from './safe-fetch.ts';

const ISO_DURATION = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

export function parseIsoDuration(value: string): number | null {
  const match = ISO_DURATION.exec(value);
  if (!match || value === 'P' || value.endsWith('T')) return null;
  const part = (index: number) => Number(match[index] ?? 0);
  return ((part(1) * 24 + part(2)) * 60 + part(3)) * 60 + part(4);
}

export function youtubeVideoId(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\./, '');
  if (host === 'youtu.be') return parsed.pathname.slice(1) || null;
  if (host !== 'youtube.com' && host !== 'm.youtube.com') return null;
  if (parsed.pathname.startsWith('/shorts/')) return parsed.pathname.split('/')[2] || null;
  return parsed.searchParams.get('v');
}

export type VideoRow = { id: number; url: string };
export type DurationRow = { id: number; duration_s: number };

export type DurationStore = {
  missing(limit: number): Promise<VideoRow[]>;
  record(rows: DurationRow[]): Promise<void>;
};

const API = 'https://www.googleapis.com/youtube/v3/videos';
const VIDEOS_PER_CALL = 50;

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
    if (!video) continue;
    const list = byVideo.get(video);
    if (list) list.push(row.id);
    else byVideo.set(video, [row.id]);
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
