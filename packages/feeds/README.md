# packages/feeds

The feed engine (`@better-rss/feeds`). It takes a URL and leaves rows in Postgres. It has no entry point; the Edge Functions and three scripts call it. The app imports only its types.

A feed’s path: `ingest` or `refresh` → `safe-fetch` → `parse` → `normalize` → `feed-store`.

`ingest` finds the feed behind a URL: a platform rule, the page's alternate links, or a guessed path. `refresh` skips parsing when the body hasn't changed. `schedule` decides when each feed is fetched next.

The other jobs:

- `topics` (worker `/topics`): up to three topics and a safety verdict per feed, from Cloudflare Workers AI.
- `importer` (worker `/importer`): works through queued OPML imports by way of `ingest`.
- `durations` (worker `/refresh`): YouTube lengths, when `YOUTUBE_API_KEY` is set.
- `article` (api `/article`): picks the Reader's text: the feed's, the extracted page's, or the browser.

## Stores

A job never touches the database itself. It takes a store, and each store is built on `Rpc`, a typed call to a SQL function (`src/rpc.ts`). Production passes `supabaseRpc(db)`. Database tests pass `pgliteRpc(db)` from `supabase/test`, which answers as Supabase does. Unit tests pass fakes from `test/support.ts`.

The same code runs under Deno in the Edge Functions and under Node everywhere else. So npm versions are pinned twice, here and in `supabase/functions/deno.json`, and `test/deno-versions.test.ts` fails if they differ.

## Try it

```sh
pnpm feed <url>                  # what ingest would save; --json for every row
pnpm feed <url> --save           # keep it as a test case in test/real-feeds/
pnpm article <url>               # the Reader's choice and score
pnpm article <url> --feed <url>  # the same, with the item's own feed text
pnpm catalog:seed <file.opml>    # ingest every feed in an OPML file into SUPABASE_URL
```

Only `catalog:seed` writes to a database. It needs `SUPABASE_SERVICE_ROLE_KEY`. A group named "starter" marks starter feeds; `--explore` pins the feeds to Explore.

## To change X, edit Y

- What the app sends and receives: `src/api.ts`. Typecheck then shows what breaks.
- How a URL becomes a feed: `src/ingest.ts`.
- Allowed hosts, sizes, redirects, timeouts: `src/safe-fetch.ts`.
- Reading RSS, Atom, RDF or JSON Feed: `src/parse.ts`.
- Titles, IDs, images, media, kind, order: `src/normalize.ts`.
- Which HTML survives: `src/sanitize.ts`.
- URL cleanup and private-feed detection: `src/url.ts`. The app has a copy; `test/url-cases.ts` tests both.
- Fetch timing, backoff, moved feeds: `src/schedule.ts`.
- The SQL behind a store: `supabase/migrations`, then `pnpm db:types`. Never edit `src/database.types.ts` by hand.

## Tests

- `src/*.test.ts`: unit tests, beside each file.
- `test/real-feeds.test.ts`: every saved feed in `test/real-feeds/`, parsed and compared with its snapshot.
- `test/*.integration.test.ts`: ingest, refresh and topics against the real schema in PGlite. These run with `pnpm test:db`; the rest with `pnpm test:unit`.

When a snapshot changes on purpose, update it and read the diff:

```sh
pnpm test packages/feeds/test/real-feeds.test.ts --test-update-snapshots
git diff packages/feeds/test/real-feeds
```
