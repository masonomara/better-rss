// Real feeds saved by `pnpm feed <url> --save`, and what the pipeline makes of them. real-feeds.test.ts compares that
// output against each feed's snapshot, so a change to parsing or cleanup shows up as a diff across real feeds.
import { readFileSync, writeFileSync } from 'node:fs';
import { normalizeFeed } from '@better-rss/server/normalize.ts';
import { parseFeedBody } from '@better-rss/server/parse.ts';
import { decodeBody } from '@better-rss/server/safe-fetch.ts';

export const REAL_FEEDS_DIR = new URL('./real-feeds/', import.meta.url);
const MANIFEST = new URL('feeds.json', REAL_FEEDS_DIR);

/** Everything besides the body that the pipeline needs to reproduce the fetch. */
export type SavedFeed = {
  file: string;
  url: string;
  contentType: string | null;
  fetchedAt: string;
  site?: { url: string; title: string | null; ogImage: string | null };
};

export function readManifest(): Record<string, SavedFeed> {
  return JSON.parse(readFileSync(MANIFEST, 'utf8'));
}

export function writeManifest(manifest: Record<string, SavedFeed>): void {
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(MANIFEST, `${JSON.stringify(sorted, null, 2)}\n`);
}

export const snapshotPath = (name: string): URL => new URL(`${name}.snapshot.json`, REAL_FEEDS_DIR);

/** The feed and item rows ingest would save for this feed, the first time it sees it. */
export function normalizeSaved(entry: SavedFeed) {
  const bytes = readFileSync(new URL(entry.file, REAL_FEEDS_DIR));
  return normalizeFeed(parseFeedBody(decodeBody(bytes, entry.contentType)), {
    feedUrl: entry.url,
    fetchedAt: new Date(entry.fetchedAt),
    firstIngest: true,
    site: entry.site,
  });
}
