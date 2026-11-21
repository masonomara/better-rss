# Better RSS

A calm, chronological RSS reader with discovery. React Native (iOS first), backed by Supabase.

## Setup

    pnpm install
    pnpm env:setup
    pnpm ingest https://www.theverge.com

`pnpm env:setup` starts local Supabase (Docker required) and writes `.env`.

## Layout

    packages/core     pure functions: parsing, cleanup, dedupe, dates (no I/O)
    packages/server   fetch, discovery, ingest (Node CLI and Edge Functions)
    supabase/         schemas (source of truth), migrations, Edge Functions
    apps/mobile       React Native app
    docs/             goal, research, plans, spike write-ups

## Commands

    pnpm typecheck        tsc for core, server and scripts, plus the core purity check
    pnpm test             unit, fixture, and database tests (database tests run in-process on PGlite)
    pnpm deno:check       Edge Function import maps and type check under Deno
    pnpm exit-test        the Phase 0 exit test against live URLs
    pnpm fixtures:snapshot  refresh packages/core/fixtures/feeds from the network

## Fixtures

`packages/core/fixtures/feeds` holds real feed bodies and is refreshed with `pnpm fixtures:snapshot`. Bodies over 400 KB are skipped, and stress feeds are generated inside tests instead. Keep the repository private while it holds publishers' content.
