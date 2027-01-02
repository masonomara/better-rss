# Better RSS

An RSS reader for iPhone. Everyone reads from one shared catalog of feeds, fetched once on the server.

## Folders

- [`apps/mobile`](apps/mobile): the React Native app.
- [`apps/web`](apps/web): the website. Plain HTML.
- [`packages/feeds`](packages/feeds): the feed engine. It turns a URL into rows.
- [`supabase`](supabase): the schema, the two Edge Functions and their tests.
- [`docs`](docs): the goal, research, scope and plans, in the order written.

## Set up

You need Node 24+, pnpm, Docker and the Supabase CLI. For iOS, Xcode and Ruby's Bundler.

```sh
pnpm install
pnpm dev     # local Supabase, with a few starter feeds
(cd apps/mobile/ios && bundle install && bundle exec pod install)
```

Then, from `apps/mobile`, run `pnpm start` and, in a second terminal, `pnpm ios`. Debug builds talk to your local Supabase; the dev menu (Cmd+D) switches to production. For a sign-in code, run `pnpm dev:code`.

`pnpm dev` is safe to rerun and keeps local data. `pnpm db:reset` wipes it and seeds again. For more feeds, load any OPML file:

```sh
eval "$(supabase status -o env | grep -E '^(API_URL|SERVICE_ROLE_KEY)=')"
SUPABASE_URL=$API_URL SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY pnpm catalog:seed feeds.opml
```

## Commands

```sh
pnpm check          # lint, typecheck, unused code; CI runs this
pnpm fix            # apply lint fixes
pnpm test           # unit tests, then database tests
pnpm test <file>    # one file
pnpm test:watch     # unit tests, rerun on save
pnpm e2e            # Maestro flows in apps/mobile/.maestro, on a simulator
pnpm dev:code       # newest local sign-in code, also copied
pnpm db:schema      # rewrite supabase/schema.sql after a migration
pnpm db:ship        # before deploying: checks production, prints what to run
pnpm feed <url>     # what the engine would save for a URL
pnpm article <url>  # what the Reader would show
```

Each folder's README covers the rest.
