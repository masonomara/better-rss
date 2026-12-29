# Better RSS

A calm, chronological RSS reader with discovery. React Native (iOS first), backed by Supabase.

## Setup

    pnpm install
    supabase start
    cp .env.example .env
    pnpm ingest https://www.theverge.com

`supabase start` boots local Supabase (Docker required). Fill in `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` in `.env` from `supabase status`.

Topic tagging runs on Cloudflare Workers AI over its REST API. Set `CLOUDFLARE_ACCOUNT_ID` and a `CLOUDFLARE_API_TOKEN` scoped to `Workers AI - Read` and `Workers AI - Edit` in `.env`, then run `pnpm topics:tag` to tag the catalog.

## Layout

    packages/core     pure functions: parsing, cleanup, dedupe, dates (no I/O)
    packages/server   fetch, discovery, ingest (Node CLI and Edge Functions)
    supabase/         schemas (source of truth), migrations, Edge Functions
    apps/mobile       React Native app (iOS first)
    apps/web          the public site: bot contact page and privacy
    docs/             goal, research, plans

## Commands

    pnpm typecheck        tsc for core, server, scripts, and mobile
    pnpm test             unit, fixture, and database tests (database tests run in-process on PGlite)
    pnpm deno:check       Edge Function import maps and type check under Deno
    pnpm exit-test        the Phase 0 exit test against live URLs
    pnpm fixtures:snapshot  refresh packages/core/fixtures/feeds from the network
    pnpm catalog:seed <file.opml> [--explore]  ingest an OPML file; feeds in a `Starter` folder become the guest's first screen, and `--explore` pins every feed in Explore
    pnpm topics:tag       tag every untagged feed with a safety label and topics
    pnpm worker:status [--days n]  worker runs, fetch outcomes, bytes fetched, reader extractions, overdue feeds and feed health
    pnpm cost:report [--days n] [--plan n --compute n --egress-gb n --neurons n --other n]  monthly cost and cost per 1,000 feeds

`catalog:seed`, `topics:tag`, `worker:status` and `cost:report` read `.env`; point them at production with `ENV_FILE=.env.production`.

## The app

    cd apps/mobile/ios && bundle exec pod install
    pnpm --filter @better-rss/mobile start
    pnpm --filter @better-rss/mobile ios

Sign in with Apple and Google need a physical iPhone. To ship a TestFlight build, run `sh scripts/testflight.sh`, or archive from Xcode the first time.

## Fixtures

`packages/core/fixtures/feeds` holds real feed bodies and is refreshed with `pnpm fixtures:snapshot`. Bodies over 400 KB are skipped, and stress feeds are generated inside tests instead. Keep the repository private while it holds publishers' content.
