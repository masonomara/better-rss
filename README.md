# Better RSS

A calm, chronological RSS reader with discovery. React Native (iOS first), backed by Supabase.

## Setup

    pnpm install
    pnpm env:setup
    pnpm ingest https://www.theverge.com

`pnpm env:setup` starts local Supabase (Docker required) and writes `.env`.

Topic tagging runs on Cloudflare Workers AI. Once: `pnpm --filter @better-rss/classify exec wrangler login`, then `pnpm --filter @better-rss/classify exec wrangler deploy`, `wrangler secret put CLASSIFY_KEY` with a long random value, and put the Worker's URL and that key in `.env` as `CLASSIFY_URL` and `CLASSIFY_KEY`. `pnpm topics:tag` then tags the catalog.

## Layout

    packages/core     pure functions: parsing, cleanup, dedupe, dates (no I/O)
    packages/server   fetch, discovery, ingest (Node CLI and Edge Functions)
    supabase/         schemas (source of truth), migrations, Edge Functions
    workers/classify  Cloudflare Worker: Workers AI safety and topic classification
    apps/mobile       React Native app (iOS first)
    apps/web          the public site: bot contact page and privacy
    docs/             goal, research, plans, spike write-ups

## Commands

    pnpm typecheck        tsc for core, server and scripts, plus the core purity check
    pnpm test             unit, fixture, and database tests (database tests run in-process on PGlite)
    pnpm deno:check       Edge Function import maps and type check under Deno
    pnpm exit-test        the Phase 0 exit test against live URLs
    pnpm fixtures:snapshot  refresh packages/core/fixtures/feeds from the network
    pnpm catalog:seed <file.opml> [--explore]  ingest an OPML file; feeds in a `Starter` folder become the guest's first screen, and `--explore` pins every feed in Explore
    pnpm topics:tag       tag every untagged feed with a safety label and topics through the classify Worker
    pnpm worker:status [--days n]  worker runs, fetch outcomes, bytes fetched, reader extractions, overdue feeds and feed health
    pnpm cost:report [--days n] [--plan n --compute n --egress-gb n --neurons n --other n]  monthly cost and cost per 1,000 feeds

`catalog:seed`, `topics:tag`, `worker:status` and `cost:report` read `.env`; point them at production with `ENV_FILE=.env.production` and at staging with `ENV_FILE=.env.staging`.

## The app

    cd apps/mobile/ios && bundle exec pod install
    pnpm --filter @better-rss/mobile start
    pnpm --filter @better-rss/mobile ios

To point a Debug build at the staging project, fill in `staging` in `apps/mobile/src/lib/config.ts` (see `docs/production.md`). Sign in with Apple and Google need a physical iPhone. To ship a TestFlight build, run `sh scripts/testflight.sh`, or archive from Xcode the first time.

## Fixtures

`packages/core/fixtures/feeds` holds real feed bodies and is refreshed with `pnpm fixtures:snapshot`. Bodies over 400 KB are skipped, and stress feeds are generated inside tests instead. Keep the repository private while it holds publishers' content.
