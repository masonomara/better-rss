# supabase

The backend: a Postgres schema and two Edge Functions. The Supabase CLI expects this folder and its names.

## The schema

`migrations/` is the whole schema: tables, views, SQL functions, row-level security and cron jobs. The app writes its own rows (follows, collections, preferences) straight to tables; row-level security decides what it may touch. Wider reads, like the timeline and search, are SQL functions.

`schema.sql` is the same schema in one readable file, generated from the migrations. Don't edit it.

Production is migrated forward. Never edit a migration that has shipped; add a new one, written to be safe to run twice. Then regenerate the two files built from the migrations (the tests fail until both match):

```sh
pnpm db:schema    # schema.sql
pnpm db:types     # packages/feeds/src/database.types.ts, from the local stack, so apply the migration there first
```

## The Edge Functions

Both run code from `packages/feeds` (imported through `functions/deno.json`).

- **`api`**, called by the app. Every route needs a signed-in user.
  - `/add-feed`: find the feed behind a URL and add it to the catalog.
  - `/article`: the Reader's text for an item.
  - `/apple-token`, `/delete-account`: Sign in with Apple, and deleting an account.
- **`worker`**, called by cron with the worker key.
  - `/refresh`: fetch the feeds that are due. Every minute.
  - `/importer`: work through queued OPML imports. Every minute.
  - `/topics`: tag new feeds with topics. Every ten minutes. Cron still calls it `/tagger`; the alias goes when a migration renames it.

Other cron jobs are plain SQL: they prune old worker runs, guests, extractions and unfollowed private feeds.

## Local

`pnpm dev` runs it all in Docker and seeds the starter feeds in `seed-feeds.opml`. The first time, it writes `functions/.env` with `WORKER_KEY=local-worker-key` and `TOPICS=off`. Cron finds the worker through two Vault secrets, `project_url` and `worker_key`, which `seed.sql` sets when the database is created or reset.

The functions read `functions/.env`, and see the files they import, only when the stack starts. After changing either, run `supabase stop && pnpm dev`. Stopping keeps the data; `pnpm db:reset` wipes it and seeds again. To apply a new migration and keep the data, run `supabase migration up --local`.

Optional keys for `functions/.env`: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` for topics (then remove `TOPICS=off`), `YOUTUBE_API_KEY` for video lengths.

## Deploy

```sh
pnpm db:ship
```

It only reads production. It checks that production matches the migrations it has applied and that cron runs its current job definitions, shows what a push would apply, and prints the commands to run, in order: usually `supabase functions deploy api worker`, then `supabase db push --remote`. Push first only when a pending migration changes an SQL function the new server code calls. Without `--remote`, this CLI pushes to the local stack.

Production secrets are set with `supabase secrets set NAME=value`: `WORKER_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `YOUTUBE_API_KEY`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_CLIENT_ID`, `APPLE_PRIVATE_KEY`. Its Vault holds `project_url`, the project's URL, and `worker_key`, the same value as `WORKER_KEY`. Set those once in the SQL editor with `select vault.create_secret('<value>', '<name>');`.

## Tests

`pnpm test:db` runs `test/` against every migration in PGlite, an in-memory Postgres. No Docker.

- `test/harness.ts` builds the database once. `maker(db)` inserts typed rows (`make.feed`, `make.item`, `make.user`, `make.follow`, `make.row`). `as(db, actor, run)` runs SQL as a guest, a user or the service role, so each test checks what RLS allows.
- `test/pglite-rpc.ts` calls SQL functions by parameter name the way Supabase does, typed by `database.types.ts`. Tests call functions through it, and the feed engine's stores run unchanged against it.
- `test/generated.test.ts` fails when `schema.sql` or `database.types.ts` no longer matches the migrations. `test/migrations.test.ts` runs every post-baseline migration twice.
- `test/security.test.ts` needs no database and runs with the unit tests. It checks that every route rejects bad credentials and that only allowlisted files reach the network.

`config.toml` holds local settings, `seed.sql` the local Vault secrets, and `templates/otp.html` the sign-in code email.
