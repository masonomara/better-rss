# supabase

The backend: a Postgres schema and two Edge Functions. The Supabase CLI expects this folder and its names.

## The schema

`migrations/` is the whole schema: tables, views, SQL functions, row-level security and cron jobs. The app writes its own rows (follows, collections, preferences) straight to tables; row-level security decides what it may touch. Wider reads, like the timeline and search, are SQL functions.

Production is migrated forward. Never edit a migration that has shipped; add a new one. After any change, run `pnpm db:types` to regenerate `packages/feeds/src/database.types.ts`.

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

Secrets: `WORKER_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `YOUTUBE_API_KEY` and `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_CLIENT_ID`, `APPLE_PRIVATE_KEY`. Cron reads `project_url` and `worker_key` from the Vault.

When a new worker sends fields the old schema ignores, deploy the functions before pushing the migration.

## Tests

`pnpm test:db` runs `test/` against every migration in PGlite, an in-memory Postgres. No Docker.

- `test/harness.ts` builds the database once. `as(db, actor, run)` runs SQL as a guest, a user or the service role, so each test checks what RLS allows.
- `test/pglite-rpc.ts` answers SQL function calls the way Supabase does, so the feed engine's stores run unchanged against it.
- `test/security.test.ts` needs no database and runs with the unit tests. It checks that every route rejects bad credentials and that only allowlisted files reach the network.

`config.toml` holds local settings. `templates/otp.html` is the sign-in code email.
