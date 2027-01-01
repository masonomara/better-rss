# @better-rss/feeds

The feed engine: everything between a URL and rows in Postgres. It has no entry point of its own. The Edge Functions in `supabase/functions` import it (`api` and `worker`), `scripts/seed-catalog.ts` uses it to fill the catalog, and the app imports only its types (`api.ts`, `database.types.ts`).

The same files run under Deno (Edge Functions) and Node (tests, scripts), so npm versions are pinned twice: in `packages/feeds/package.json` and in `supabase/functions/deno.json`. `test/deno-versions.test.ts` fails if they drift.

## Pipeline

```
api /add-feed    ─► ingest  ─┐
                             ├─► safe-fetch ─► parse ─► normalize ─► feed-store
worker /refresh  ─► refresh ─┘
```

A refresh skips parsing when the feed is unchanged, and `schedule` decides when each feed is fetched next. The other jobs:

- `worker /refresh` also runs `durations`, which fills in YouTube lengths when `YOUTUBE_API_KEY` is set.
- `worker /importer` runs `importer`, which feeds the OPML import queue through `ingest`.
- `worker /topics` runs `topics`, which gets up to three topics and a safety verdict from Cloudflare Workers AI.
- `api /article` runs `article`, which picks the Reader's text: the feed's, the extracted page's, or the browser.

Every job takes its store and anything else it talks to (fetcher, clock, classifier) as arguments. Each store (`feedStore`, `topicStore`, `importStore`, `durationStore`, `articleStore`) is built on an `Rpc` from `src/rpc.ts`, a typed call to a Postgres function. Production passes `supabaseRpc(db)`; the database tests pass `pgliteRpc(db)` from `supabase/test/pglite-rpc.ts`, which answers the way Supabase does, so they run the same store code. Unit tests pass fakes from `test/support.ts` instead.

## Try it on a real URL

```sh
pnpm feed <url>                  # what ingest would save for a new feed; --json for every row
pnpm feed <url> --save           # keep it as a test case in test/real-feeds/
pnpm article <url>               # the Reader's decision and score for one article
pnpm article <url> --feed <url>  # decide using that item's own feed text, as the app does; --html prints it
```

Neither command touches a database. `--save` refuses private feeds and bodies over 256 KB.

`pnpm catalog:seed <file.opml> [--explore]` is the one that writes: it ingests every feed in an OPML file into the Supabase at `SUPABASE_URL` (with `SUPABASE_SERVICE_ROLE_KEY`). Feeds in a group named "starter" become starter feeds, and `--explore` pins them all to Explore.

## To change X, edit Y

- **What the app sends or gets from `api`:** `src/api.ts`, then fix whatever fails typecheck in the Edge Function and the app.
- **How a typed URL becomes a feed** (platform URLs, discovery, guessed paths): `src/ingest.ts`.
- **Which hosts, ports, sizes, redirects and timeouts are allowed:** `src/safe-fetch.ts`.
- **Reading a feed format** (RSS, Atom, RDF, JSON Feed): `src/parse.ts`.
- **Titles, item IDs, images, media, feed kind, categories, sort order:** `src/normalize.ts`.
- **Which HTML survives, plain text, word counts:** `src/sanitize.ts`.
- **URL cleanup, tracking parameters, private-feed detection:** `src/url.ts`. The app keeps its own copy; `test/url-cases.ts` runs against both.
- **How often feeds are fetched, backoff, health, redirects that move a feed:** `src/schedule.ts`.
- **What a refresh does with a fetch result:** `src/refresh.ts`.
- **When the Reader extracts a page and which text it shows:** `src/article.ts`.
- **Topic rules, prompts, models:** `src/topics.ts`.
- **OPML import outcomes:** `src/importer.ts`.
- **YouTube durations:** `src/durations.ts`.
- **The SQL behind any store:** `supabase/migrations`, then `pnpm db:types` to regenerate `src/database.types.ts`. Never edit that file by hand.

## Tests

`pnpm test:unit` runs in a couple of seconds, with no network or database:

- **Unit tests** sit beside each file as `src/<file>.test.ts` and cover that file's logic.
- **Real feeds:** `test/real-feeds.test.ts` runs every feed saved in `test/real-feeds/` through parse and normalize and compares the result with its snapshot.
- **Version pins:** `test/deno-versions.test.ts` checks that `deno.json` matches `package.json`.
- **Security:** `supabase/test/security.test.ts` checks that only allowlisted files in this package and the Edge Functions make network calls, and that every Edge Function route checks credentials. It lives with the Edge Function tests but needs no database, so it runs here.

`pnpm test:db` runs the **integration tests** (`test/*.integration.test.ts`): ingest, refresh and topic assignment against the real schema in an in-memory Postgres (PGlite).

`pnpm test` runs both; `pnpm test <file>` runs one file. Shared sample feeds, the fixture fetcher and stub stores are in `test/support.ts`.

When a real-feed snapshot fails after a change you meant to make, accept it and review the diff:

```sh
pnpm test packages/feeds/test/real-feeds.test.ts --test-update-snapshots
git diff packages/feeds/test/real-feeds
```
