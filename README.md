# Better RSS

An RSS reader for iPhone. Everyone reads from one shared catalog of feeds, fetched once on the server.

## Folders

- [`apps/mobile`](apps/mobile): the React Native app.
- [`apps/web`](apps/web): the website. Plain HTML.
- [`packages/feeds`](packages/feeds): the feed engine. It turns a URL into rows.
- [`supabase`](supabase): the schema, the two Edge Functions and their tests.
- [`docs`](docs): the goal, research, scope and plans, in the order written.

## Commands

Node 24 or newer. Run `pnpm install` once.

```sh
pnpm check          # lint, typecheck, unused code; CI runs this
pnpm fix            # apply lint fixes
pnpm test           # unit tests, then database tests
pnpm test <file>    # one file
pnpm test:watch     # unit tests, rerun on save
pnpm e2e            # Maestro flows in apps/mobile/.maestro, on a simulator
pnpm dev:code       # newest local sign-in code, also copied
pnpm feed <url>     # what the engine would save for a URL
pnpm article <url>  # what the Reader would show
```

Each folder's README covers the rest.
