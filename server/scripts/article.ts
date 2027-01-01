// pnpm article <url> [--feed <feed url>] [--html]
// Runs the Reader's decision for one article: feed text, the extracted page, or the browser. Without --feed it
// decides as if the feed carried no text; with it, the item's own feed text is used, as in the app.
import { parseArgs } from 'node:util';
import { type ExtractionRecord, readArticle } from '@better-rss/server/article.ts';
import { discover } from '@better-rss/server/ingest.ts';
import { normalizeFeed } from '@better-rss/server/normalize.ts';
import { safeFetch } from '@better-rss/server/safe-fetch.ts';
import { wordCount } from '@better-rss/server/sanitize.ts';
import { normalizeUrl } from '@better-rss/server/url.ts';

const USAGE = 'usage: pnpm article <url> [--feed <feed url>] [--html]';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const { positionals, values } = (() => {
  try {
    return parseArgs({ allowPositionals: true, options: { feed: { type: 'string' }, html: { type: 'boolean' } } });
  } catch (error) {
    return fail(`${(error as Error).message}\n${USAGE}`);
  }
})();
const input = positionals[0] ?? fail(USAGE);
const feedInput = values.feed;
const url = normalizeUrl(input) ?? fail(`Not a URL: ${input}`);

async function feedText(feedUrl: string): Promise<string | null> {
  const found = await discover(normalizeUrl(feedUrl) ?? fail(`Not a URL: ${feedUrl}`), safeFetch).catch(
    (error: Error) => fail(`Couldn't fetch the feed: ${error.message}`),
  );
  if (found.kind === 'no_feed') fail(`No feed found at ${feedUrl}`);
  const { items } = await normalizeFeed(found.raw, { feedUrl: found.res.canonicalUrl, fetchedAt: new Date() });
  const item = items.find((candidate) => candidate.url && normalizeUrl(candidate.url) === url);
  if (!item) fail(`${url} isn't among the feed's ${items.length} items.`);
  return item.content_html;
}

const contentHtml = feedInput ? await feedText(feedInput) : null;
const recorded: ExtractionRecord[] = [];
const answer = await readArticle(1, 'cli', null, {
  store: {
    source: async () => ({ url, kind: 'article', contentHtml, mode: 'auto', cached: null }),
    allow: async () => true,
    record: async (_, record) => {
      recorded.push(record);
    },
  },
});
const extraction = recorded[0];

const rows: [string, string][] = [
  ['feed text', feedInput ? `${wordCount(contentHtml)} words` : 'not given (--feed <feed url> to use it)'],
  [
    'extraction',
    !extraction
      ? 'skipped: the feed text is long enough'
      : extraction.ok
        ? `${extraction.words} words, link density ${extraction.link_density.toFixed(2)}, ${extraction.ms} ms`
        : `failed: ${extraction.reason}`,
  ],
  [
    'reader shows',
    answer.source === 'browser'
      ? `browser (${answer.reason})`
      : `${answer.source}${answer.score === null ? '' : `, score ${answer.score.toFixed(2)}`}`,
  ],
];
console.log(url);
for (const [label, value] of rows) console.log(`  ${label.padEnd(12)} ${value}`);
if (values.html && answer.source !== 'browser') console.log(`\n${answer.html}`);
