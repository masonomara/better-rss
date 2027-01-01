// pnpm feed <url> [--json] [--save]
// Runs a live URL through the same steps ingest takes for a new feed (platform mapping, discovery, fetch, parse,
// normalize) and prints what would be saved. Nothing touches a database.
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { directFeedUrl, discover } from '@better-rss/feeds/ingest.ts';
import { normalizeFeed } from '@better-rss/feeds/normalize.ts';
import { safeFetch } from '@better-rss/feeds/safe-fetch.ts';
import { isPrivateFeedUrl, normalizeUrl } from '@better-rss/feeds/url.ts';
import { normalizeSaved, REAL_FEEDS_DIR, readManifest, snapshotPath, writeManifest } from '../test/real-feeds.ts';

const MAX_SAVED_BYTES = 256 * 1024;
const SHOWN_ITEMS = 15;
/** What each item's ID was made from; see assignItemKeys. */
const KEY_SOURCE: Record<string, string> = { 'g:': 'guid', 'l:': 'link', 'h:': 'hash' };

const USAGE = 'usage: pnpm feed <url> [--json] [--save]';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const { positionals, values } = (() => {
  try {
    return parseArgs({ allowPositionals: true, options: { json: { type: 'boolean' }, save: { type: 'boolean' } } });
  } catch (error) {
    return fail(`${(error as Error).message}\n${USAGE}`);
  }
})();
const input = positionals[0] ?? fail(USAGE);
const typed = normalizeUrl(input) ?? fail(`Not a URL: ${input}`);
const direct = isPrivateFeedUrl(typed) ? null : directFeedUrl(typed);
const found = await discover(direct ?? typed, safeFetch).catch((error: Error) =>
  fail(`Couldn't fetch: ${error.message}`),
);
if (found.kind === 'no_feed') fail(`No feed found at ${typed}`);

const { res, raw, site } = found;
const fetchedAt = new Date();
const { feed, items } = await normalizeFeed(raw, { feedUrl: res.canonicalUrl, fetchedAt, firstIngest: true, site });

if (values.json) {
  console.log(JSON.stringify({ feed, items }, null, 2));
} else {
  const inputKind = direct ? 'platform URL' : site ? `page ${site.url}` : 'feed URL';
  const date = (iso: string | null) => (iso ? iso.slice(0, 16).replace('T', ' ') : '(no date)        ');
  const clock = (s: number) => new Date(s * 1000).toISOString().slice(s >= 3600 ? 11 : 14, 19);
  const rows: [string, string][] = [
    ['found via', inputKind],
    ['fetched', `${res.status}, ${Math.round(res.bytes.length / 1024)} KB, ${res.headers.get('content-type') ?? '?'}`],
    ['title', `${feed.title}${feed.title_raw !== feed.title ? `   (raw: "${feed.title_raw}")` : ''}`],
    ['section', feed.section ?? '—'],
    ['kind', feed.kind],
    ['site', feed.site_url ?? '—'],
    ['image', feed.image_url ?? '—'],
    ['categories', feed.categories.join(', ') || '—'],
    ['items', `${items.length} kept of ${raw.items.length}`],
  ];
  console.log(feed.url);
  for (const [label, value] of rows) console.log(`  ${label.padEnd(11)} ${value}`);
  console.log();
  for (const item of items.slice(0, SHOWN_ITEMS)) {
    const flags = [
      KEY_SOURCE[item.item_key.slice(0, 2)],
      item.reader_ready ? 'reader' : null,
      item.image_url ? 'image' : null,
      item.media_url ? `${item.media_type ?? 'media'}${item.duration_s ? ` ${clock(item.duration_s)}` : ''}` : null,
    ];
    console.log(`  ${date(item.published_at)}  ${item.title || '(untitled)'}`);
    console.log(`  ${' '.repeat(16)}  ${flags.filter(Boolean).join(' · ')}   ${item.url ?? '(no link)'}`);
  }
  if (items.length > SHOWN_ITEMS) console.log(`  …and ${items.length - SHOWN_ITEMS} more (--json shows all)`);
}

if (values.save) {
  // Saved feeds are committed, so nothing private or unreasonably large goes in.
  if ([typed, res.url, res.canonicalUrl, ...res.visited].some(isPrivateFeedUrl)) fail('Not saving a private feed.');
  if (res.bytes.length > MAX_SAVED_BYTES)
    fail(`Not saving: ${Math.round(res.bytes.length / 1024)} KB is over the 256 KB limit.`);

  // Named after what was typed: a feed URL's query string can be all that tells two feeds apart (YouTube's is).
  const typedUrl = new URL(typed);
  const typedPath = typedUrl.pathname.replace(/\.(xml|rss|atom|json)$/i, '');
  const name = `${typedUrl.hostname.replace(/^www\./, '')}${typedPath}`
    .replace(/[^a-z0-9.]+/gi, '-')
    .replace(/-+$/, '');
  const contentType = res.headers.get('content-type');
  const file = `${name}.${/json/i.test(contentType ?? '') ? 'json' : 'xml'}`;
  const manifest = readManifest();
  const replacing = name in manifest;

  writeFileSync(new URL(file, REAL_FEEDS_DIR), res.bytes);
  manifest[name] = { file, url: res.canonicalUrl, contentType, fetchedAt: fetchedAt.toISOString(), site };
  writeManifest(manifest);
  // Same output and format as the snapshot test writes, so the new feed passes until the pipeline changes.
  writeFileSync(snapshotPath(name), JSON.stringify(await normalizeSaved(manifest[name]), null, 2));

  console.log(
    `\n${replacing ? 'Replaced' : 'Saved'} ${name}: packages/feeds/test/real-feeds/${file} and its snapshot.`,
  );
}
