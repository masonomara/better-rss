# Better RSS

A mobile RSS reader with a shared feed catalog, built on React Native and Supabase. iOS first.

## Where things are

- **`apps/mobile`**: the React Native app. Screens, components, queries (`src/data`) and app logic (`src/lib`) live in `src/`. Native module specs for codegen are in `specs/`.
- **`apps/web`**: the website, plain HTML pages (landing, privacy, terms, contact, account deletion).
- **`packages/feeds`** (`@better-rss/feeds`): the feed engine, everything between a URL and rows in Postgres. See [its README](packages/feeds/README.md).
- **`supabase`**: the backend. `migrations/` is the schema, `functions/` the two Edge Functions (`api` for the app, `worker` for cron jobs), `templates/` the sign-in email, and `test/` the database and Edge Function tests.
- **`docs`**: the goal, research, scope and plans, numbered in the order they were written. See [docs/README.md](docs/README.md).

## Commands

Install with `pnpm install` (Node 24 or newer).

```sh
pnpm check           # Biome, typecheck and knip, the same as CI
pnpm fix             # apply Biome's fixes
pnpm test            # unit tests, then database tests (in-memory Postgres, no Docker)
pnpm test <file>     # one test file
pnpm feed <url>      # what the feed engine would save for a URL
pnpm article <url>   # what the Reader would show for an article
pnpm db:types        # regenerate database types after a migration (needs local Supabase)
```

Run the app from `apps/mobile`: `pnpm start` for Metro against production, or `pnpm start:local` against a local Supabase (`supabase start`). Then `pnpm ios` or `pnpm android`.
