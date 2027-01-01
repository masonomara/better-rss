import type { ArticleRequest } from '@better-rss/server/api.ts';
import { createMMKV } from 'react-native-mmkv';
import type { ArticleResponse } from '../lib/api.ts';
import { supabase } from '../lib/supabase.ts';

const storage = createMMKV({ id: 'offline' });
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const FILL_PER_LAUNCH = 5;
let epoch = 0;

export type OfflineArticle = {
  source: 'feed' | 'extracted';
  html: string;
  image: { src: string; original: string } | null;
};

const PARTS = ['source', 'html', 'image', 'image_url', 'online'] as const;
const key = (id: number, part: (typeof PARTS)[number]) => `${id}:${part}`;

function asSource(value: string | undefined): OfflineArticle['source'] | null {
  return value === 'feed' || value === 'extracted' ? value : null;
}

async function dataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (blob.size > MAX_IMAGE_BYTES) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function fetchArticle(itemId: number): Promise<ArticleResponse> {
  const { data, error } = await supabase.functions.invoke<ArticleResponse>('api/article', {
    body: { item_id: itemId } satisfies ArticleRequest,
  });
  if (error || !data) throw error ?? new Error('article failed');
  return data;
}

export function readOffline(id: number): OfflineArticle | null {
  const source = asSource(storage.getString(key(id, 'source')));
  const html = storage.getString(key(id, 'html'));
  if (!source || html === undefined) return null;
  const src = storage.getString(key(id, 'image'));
  const original = storage.getString(key(id, 'image_url'));
  return { source, html, image: src && original ? { src, original } : null };
}

const hasOffline = (id: number): boolean => storage.contains(key(id, 'source'));

export async function saveOffline(id: number, imageUrl: string | null): Promise<boolean> {
  if (hasOffline(id)) return true;
  const current = epoch;
  const article = await fetchArticle(id).catch(() => null);
  if (epoch !== current || !article) return false;
  if (article.source === 'browser') {
    storage.set(key(id, 'online'), true);
    return false;
  }
  const image = imageUrl ? await dataUrl(imageUrl) : null;
  if (epoch !== current) return false;
  storage.set(key(id, 'html'), article.html);
  if (image && imageUrl) {
    storage.set(key(id, 'image'), image);
    storage.set(key(id, 'image_url'), imageUrl);
  }
  storage.set(key(id, 'source'), article.source);
  return true;
}

export const isOnlineOnly = (id: number): boolean => storage.getBoolean(key(id, 'online')) === true;

export function removeOffline(id: number): void {
  for (const part of PARTS) storage.remove(key(id, part));
}

const offlineIds = (): number[] =>
  storage
    .getAllKeys()
    .filter((name) => name.endsWith(':source') || name.endsWith(':online'))
    .map((name) => Number(name.split(':')[0]))
    .filter(Number.isInteger);

export function clearOffline(): void {
  epoch += 1;
  storage.clearAll();
}

export async function syncOffline(bookmarks: readonly { id: number; image_url: string | null }[]): Promise<void> {
  const current = epoch;
  const wanted = new Set(bookmarks.map((card) => card.id));
  for (const id of offlineIds()) if (!wanted.has(id)) removeOffline(id);
  const missing = bookmarks.filter((card) => !hasOffline(card.id) && !isOnlineOnly(card.id)).slice(0, FILL_PER_LAUNCH);
  for (const card of missing) {
    if (epoch !== current) return;
    await saveOffline(card.id, card.image_url);
  }
}
