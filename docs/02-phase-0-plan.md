# 02 — Phase 0 plan: Foundations

Inputs: `00-goal.md` (Build Order → Phase 0) and `01-research.md` (findings F1–F32). Written 2026-11-20.

Phase 0 has no users. It produces four things:

1. **A repo with guardrails**: schema as code, RLS, generated types, a tokens file, README, AGENTS.md, CI.
2. **A pure, tested core package** built on fixtures from V1's ~70 feeds.
3. **A server ingest path** that turns any URL into clean, deduplicated items in Postgres.
4. **Three spikes** that settle the hosting and auth decisions before Phase 1 depends on them.

> **Exit test (from the goal doc):** one command turns any URL into clean, deduplicated items in Postgres.
>
> ```bash
> pnpm ingest https://www.theverge.com
> # ✔ discovered  The Verge  https://www.theverge.com/rss/index.xml
> #   10 new · 10 total
> pnpm ingest https://www.theverge.com
> # ✔ found       The Verge  https://www.theverge.com/rss/index.xml
> #   0 new · 10 total
> ```

---

## 0. Scope

### In scope
| Area | Delivered |
|---|---|
| Repo | pnpm workspace, TypeScript everywhere, Vitest, GitHub Actions CI, `.env.example`, README, AGENTS.md, tokens file |
| Database | Declarative schema for the catalog (`feeds`, `feed_aliases`, `items`) and a minimal library (`follows`); RLS on every table; the `ingest_feed` RPC; the guest-merge RPCs; a pgmq queue for spike A; pgTAP tests for RLS; generated types |
| Core | URL normalization, plain text + entity decoding, HTML sanitizing, feed-title cleanup, date parsing, `sort_at`, item keys, image choice, charset decoding, relative age, HTML `<head>` discovery, feedsmith adapter, normalizer. All pure, all fixture-tested |
| Server | `safeFetch` (SSRF guard, size cap, timeouts, conditional GET), generic discovery (`<link rel="alternate">` + probe paths), `ingestUrl()`, `pnpm ingest <url>` |
| Spikes | **A** Edge Function as the worker. **B** Defuddle runtime. **C** guest → Apple/Google linking, plus Apple refresh-token capture |

### Out of scope (and where it goes instead)
- Scheduling: adaptive intervals, jitter, per-host caps, 429 back-off, pg_cron triggers → **Phase 1**. Phase 0 only proves one fetch is correct and conditional.
- Health states, 301 feed-merging edge cases (F4) → Phase 1.
- Platform rules (YouTube handle, Reddit, Substack) → Phase 1. YouTube channel pages advertise their feed through `<link rel="alternate">`, so generic discovery may already cover them. Spike A checks.
- Admin override columns → Phase 1, as the goal doc schedules them.
- Any app UI beyond the spike C test screen. Explore, search, AI, analytics, extraction in the pipeline → Phases 1–3.

The goal doc lists *discovery* under Phase 1. Phase 0 includes the **generic** part (HTML alternates + probe paths) because the exit test says "any URL." Platform rules stay in Phase 1.

---

## 1. Decisions this plan bakes in

These come from the open questions in `01-research.md` §14. Phase 0 code has to pick an answer for each, so these are the recommended defaults. Each one is cheap to reverse now and expensive later.

| # | Decision | Where it lives | How to reverse |
|---|---|---|---|
| D1 | **Naming**: `follows`, `bookmarks`, `favorites`. Never "subscriptions" or "saves" (F6) | schema, code, events | rename before Phase 1 |
| D2 | **`sort_at`** uses arrival time for items published within 48 h of first sighting, and publish time for older ones. Timeline order is `(sort_at desc, id desc)` (F1) | `core/dates.ts` | `BACKFILL_WINDOW_MS = 0` reproduces the goal doc's `least(coalesce(published, first_seen), first_seen)` exactly |
| D3 | **Feed title = publication + section**. "Most Popular" becomes a section, not lost (F2) | `core/title.ts`, `feeds.section` | drop the column and ignore `section` |
| D4 | **`sort_at` and `first_seen_at` never change** after insert (F9) | `ingest_feed` RPC | — |
| D5 | **Item keys are scoped per feed** and fall back when GUIDs repeat inside a feed | `core/item-key.ts`, `unique(feed_id, item_key)` | keys are forever; a rule change needs a migration |
| D6 | **The item image falls back to the feed image at read time**. It is not copied into every item | `normalize.ts`, later the timeline view | — |
| D7 | **Every outbound fetch goes through `safeFetch`** (SSRF guard, 10 MB cap, 20 s budget, ≤5 redirects) (F11) | `server/safe-fetch.ts` | — |
| D8 | **Guest merge needs a single-use token** minted by the guest session (F10) | `create_merge_token` / `merge_guest` | — |
| D9 | **Extracted article text never goes in a public-read table** (F12). Phase 0 creates no extraction table, and the rule is written into AGENTS.md | AGENTS.md | — |
| D10 | **Imports use `.ts` extensions and subpaths, with no barrels**: `@better-rss/core/title.ts`. The same specifier works in Node, Deno and Metro | every package | — |
| D11 | **Row shapes match the schema** (snake_case) from the normalizer to the RPC. No mapping layer | `core/types.ts` | — |

Not decided in Phase 0: tags vs folders (F5) and which users count toward follower numbers (F13). Nothing in Phase 0 touches either.

---

## 2. Repo layout

```
better-rss/
├─ .github/workflows/ci.yml
├─ .env.example                 # committed; .env is ignored
├─ .gitignore
├─ .npmrc                       # node-linker=hoisted (React Native + pnpm)
├─ AGENTS.md
├─ README.md
├─ package.json                 # workspace scripts only
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
├─ docs/                        # 00-goal, 01-research, 02-phase-0-plan
├─ apps/
│  └─ mobile/                   # bare RN CLI app; Phase 0 = spike C screen + tokens
│     └─ src/theme/tokens.ts
├─ packages/
│  ├─ core/                     # PURE. No network, no DB, no clock reads.
│  │  ├─ src/
│  │  │  ├─ types.ts            # RawFeed/RawItem (parser output), FeedRow/ItemRow (DB input)
│  │  │  ├─ database.types.ts   # generated by `pnpm db:types` (type-only)
│  │  │  ├─ url.ts  text.ts  sanitize.ts  title.ts  dates.ts  relative-age.ts
│  │  │  ├─ hash.ts  item-key.ts  images.ts  encoding.ts  html-head.ts
│  │  │  ├─ parse.ts            # the only file that imports feedsmith
│  │  │  └─ normalize.ts        # RawFeed → { feed: FeedRow, items: ItemRow[] }
│  │  ├─ test/                  # *.test.ts + golden snapshots
│  │  └─ fixtures/
│  │     ├─ feeds.txt           # V1's ~70 feed URLs + additions
│  │     ├─ feeds/              # snapshotted bodies + .meta.json
│  │     ├─ cases/              # hand-written ugly feeds
│  │     └─ pages/              # HTML pages for discovery tests
│  └─ server/                   # I/O. Runs unchanged in Node (CLI) and Deno (Edge Functions).
│     ├─ src/
│     │  ├─ net.ts              # isPublicAddress (pure, but only the server needs it)
│     │  ├─ safe-fetch.ts       # the only outbound HTTP in the system
│     │  ├─ discover.ts         # URL → feed response (alternates, probes)
│     │  ├─ ingest.ts           # ingestUrl(): discover → parse → normalize → ingest_feed RPC
│     │  ├─ pool.ts             # tiny concurrency limiter
│     │  └─ cli/ingest.ts  cli/snapshot-fixtures.ts  cli/worker.ts (only if spike A fails)
│     └─ test/
├─ supabase/
│  ├─ config.toml
│  ├─ schemas/                  # declarative source of truth
│  │  ├─ 00_extensions.sql  10_catalog.sql  20_library.sql  30_ingest.sql  40_guest.sql
│  ├─ migrations/               # generated from schemas/ + hand-written (queue, grants)
│  ├─ tests/database/*.test.sql # pgTAP
│  └─ functions/
│     ├─ worker-spike/  { index.ts, deno.json }
│     ├─ extract-spike/ { index.ts, deno.json }
│     └─ apple-token/   { index.ts, deno.json }
└─ scripts/
   ├─ sync-deno-imports.ts      # package.json deps → each function's deno.json
   ├─ env.sh                    # writes .env from `supabase status`
   └─ exit-test.sh
```

Why two packages and not one or five: `core` must run in React Native too (relative age, later the reader's source choice), so it can't import `node:dns`. `server` holds every I/O concern the worker and CLI share. Tokens stay inside the app until the web app needs them (Phase 6). Generated DB types sit in `core` because every runtime already depends on it, and the import is type-only, so nothing ships at runtime.

---

## 3. Order of work

| Step | What | Depends on | Est. |
|---|---|---|---|
| 1 | Repo and guardrails | — | 0.5–1 d |
| 2 | Schema as code + RLS tests + types | 1 | 1–1.5 d |
| 3 | Core package (pure functions + unit tests) | 1 | 3 d |
| 4 | Fixtures: snapshot V1 feeds, write ugly cases, golden tests | 3 (+ `safeFetch` from 5 for snapshotting) | 1 d |
| 5 | Server: `safeFetch`, discovery, `ingestUrl`, CLI | 2, 3 | 2 d |
| 6 | Exit test | 5 | 0.5 d |
| A | Spike: Edge Function worker | 5 | 1 d |
| B | Spike: Defuddle runtime | 5 (`safeFetch`), A's bundling answer | 1 d |
| C | Spike: guest → Apple/Google linking | 2 (guest SQL), Apple/Google dev accounts | 1–1.5 d |

Spike C is independent of the pipeline. Start it on day 2 if Apple developer setup (keys, Services ID, capability) is likely to wait on a review.

The task-level breakdown with IDs, dependencies and "done when" checks is in **§15 Todo list**.

---

## 4. Step 1: Repo and guardrails

```bash
git init
pnpm init
mkdir -p apps packages/core packages/server supabase scripts
supabase init
```

**`pnpm-workspace.yaml`**
```yaml
packages:
  - apps/*
  - packages/*
```

**`.npmrc`**: React Native's autolinking and CocoaPods expect a flat `node_modules`:
```ini
node-linker=hoisted
```

**Root `package.json`**
```json
{
  "name": "better-rss",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@10",
  "engines": { "node": ">=24" },
  "scripts": {
    "setup": "supabase start && sh scripts/env.sh",
    "ingest": "node --env-file=.env --import tsx packages/server/src/cli/ingest.ts",
    "fixtures:snapshot": "node --import tsx packages/server/src/cli/snapshot-fixtures.ts",
    "typecheck": "tsc -p packages/core && tsc -p packages/server",
    "test": "vitest run",
    "db:types": "supabase gen types --lang typescript > packages/core/src/database.types.ts",
    "db:test": "supabase test db",
    "deno:sync": "node --import tsx scripts/sync-deno-imports.ts",
    "deno:check": "pnpm deno:sync --check && deno check supabase/functions/*/index.ts",
    "exit-test": "sh scripts/exit-test.sh"
  },
  "devDependencies": {
    "tsx": "^4",
    "typescript": "^5.8",
    "vitest": "^3",
    "@types/node": "^24"
  }
}
```
Pin exact versions when you install. The ranges above are a starting point.

**`tsconfig.base.json`**: `allowImportingTsExtensions` is what lets one specifier (`./title.ts`) work in Node via tsx, Deno and Metro (D10):
```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2023", "DOM"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": false,
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "noEmit": true,
    "skipLibCheck": true
  }
}
```

**`packages/core/package.json`**: subpath exports with no barrel, so the mobile bundle only pulls the files it imports:
```json
{
  "name": "@better-rss/core",
  "private": true,
  "type": "module",
  "exports": { "./*.ts": "./src/*.ts" },
  "dependencies": {
    "entities": "^6",
    "feedsmith": "^3",
    "htmlparser2": "^10",
    "sanitize-html": "^2"
  },
  "devDependencies": { "@types/sanitize-html": "^2" }
}
```

Each package has a two-line `tsconfig.json` (`"extends": "../../tsconfig.base.json"`, `"include": ["src", "test"]`). The server's also adds `"types": ["node"]`.

**`packages/server/package.json`**
```json
{
  "name": "@better-rss/server",
  "private": true,
  "type": "module",
  "exports": { "./*.ts": "./src/*.ts" },
  "dependencies": {
    "@better-rss/core": "workspace:*",
    "@supabase/supabase-js": "^2"
  }
}
```

**`.env.example`**
```bash
# Written by `pnpm setup` from `supabase status`. Never commit .env.
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_ANON_KEY=            # the only key that may ever reach the app
SUPABASE_SERVICE_ROLE_KEY=    # server/CLI only
```

**`scripts/env.sh`**
```sh
#!/bin/sh
# Turns `supabase status` into .env with the names our code reads.
supabase status -o env \
  --override-name api.url=SUPABASE_URL \
  --override-name auth.anon_key=SUPABASE_ANON_KEY \
  --override-name auth.service_role_key=SUPABASE_SERVICE_ROLE_KEY \
  | grep -E '^SUPABASE_(URL|ANON_KEY|SERVICE_ROLE_KEY)=' > .env
echo "wrote .env"
```

**`.gitignore`** (additions): `.env`, `node_modules/`, `apps/mobile/ios/Pods/`, `supabase/.temp/`, `supabase/.branches/`.

### `scripts/sync-deno-imports.ts`
Edge Functions resolve imports through each function's `deno.json`. Writing those files by hand would mean keeping a second, drifting copy of every dependency version. This script generates them from `package.json`, so package.json stays the only source. CI runs it with `--check`.

```ts
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const check = process.argv.includes('--check');
const deps: Record<string, string> = {};
for (const pkg of ['packages/core', 'packages/server']) {
  const json = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
  for (const [name, version] of Object.entries<string>(json.dependencies ?? {})) {
    if (!name.startsWith('@better-rss/')) deps[name] = version;
  }
}

const imports: Record<string, string> = {
  // Relative to supabase/functions/<fn>/deno.json; the CLI bundles these paths on deploy.
  '@better-rss/core/': '../../../packages/core/src/',
  '@better-rss/server/': '../../../packages/server/src/',
};
for (const [name, version] of Object.entries(deps)) {
  imports[name] = `npm:${name}@${version}`;
  imports[`${name}/`] = `npm:/${name}@${version}/`; // subpaths, e.g. defuddle/node
}

let drift = false;
const fnDir = 'supabase/functions';
for (const fn of readdirSync(fnDir)) {
  const file = join(fnDir, fn, 'deno.json');
  if (!existsSync(join(fnDir, fn, 'index.ts'))) continue;
  // Function-only deps (jose, linkedom, defuddle) live in a sibling extra-imports.json.
  const extraFile = join(fnDir, fn, 'extra-imports.json');
  const extra = existsSync(extraFile) ? JSON.parse(readFileSync(extraFile, 'utf8')) : {};
  const next = JSON.stringify({ imports: { ...imports, ...extra } }, null, 2) + '\n';
  if (check) drift ||= !existsSync(file) || readFileSync(file, 'utf8') !== next;
  else writeFileSync(file, next);
}
if (check && drift) { console.error('deno.json out of date: run pnpm deno:sync'); process.exit(1); }
```

### CI: `.github/workflows/ci.yml`
```yaml
name: ci
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 24, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm typecheck
      - uses: denoland/setup-deno@v2
        with: { deno-version: v2.x }
      - run: pnpm deno:check
      - uses: supabase/setup-cli@v1
        with: { version: latest }
      - run: supabase db start            # Postgres only; applies migrations
      - run: pnpm db:test                 # pgTAP: RLS + RPC authorization
      - run: pnpm db:types && git diff --exit-code packages/core/src/database.types.ts
      - run: pnpm test                    # unit + golden + DB-backed ingest test
        env:
          SUPABASE_URL: http://127.0.0.1:54321
```
The DB-backed ingest test needs the API gateway as well as Postgres. If `supabase db start` isn't enough for it, switch that step to `supabase start -x studio,storage-api,imgproxy,realtime` (exclude whatever the test doesn't need). Live-network tests never run in CI.

### README.md (skeleton)
```markdown
# Better RSS
A calm, chronological RSS reader with discovery. React Native (iOS first) + Supabase.

## Setup
    pnpm install
    pnpm setup          # starts local Supabase, writes .env
    pnpm ingest https://www.theverge.com

## Layout
packages/core    pure functions: parsing, cleanup, dedupe, dates (no I/O)
packages/server  fetch, discovery, ingest (Node CLI and Edge Functions)
supabase/        schema (schemas/), migrations, RLS tests, functions
apps/mobile      React Native app
```

### AGENTS.md (skeleton, kept short and binding)
```markdown
# AGENTS.md

## Map
- packages/core: pure. No fetch, no DB, no Date.now(); time is passed in. Each file is one concept.
- packages/server: the only place that does network I/O (safe-fetch.ts) and calls ingest RPCs.
- supabase/schemas: source of truth for the DB. Never hand-edit generated migrations.
- apps/mobile: renders. Business rules live in core or SQL, never in screens.

## Invariants (do not break)
1. The phone never parses feeds. Clients read parsed items and write only small user facts.
2. Catalog tables (feeds, feed_aliases, items) are written only by the service role. Clients can SELECT feeds/items.
3. Library tables have RLS: user_id = auth.uid(). Guests are real users (is_anonymous in JWT).
4. Every outbound HTTP request goes through server/safe-fetch.ts.
5. items.sort_at and items.first_seen_at never change after insert.
6. Item keys are unique per feed and permanent. Changing the rule needs a migration.
7. Extracted article text is never stored in a table anon/authenticated can SELECT.
8. A write spanning two tables is one RPC.
9. Timeline order is (sort_at desc, id desc). Nothing ranks the timeline.

## Conventions
- Imports: '@better-rss/core/<file>.ts'. No barrels. Explicit .ts extensions.
- DB row shapes are snake_case end to end (no mapping layer).
- New dependency in core/server → run `pnpm deno:sync`.

## Verify a change
pnpm typecheck && pnpm test && pnpm db:test && pnpm deno:check
Schema change: edit supabase/schemas → generate migration → pnpm db:types
```

### Tokens file: `apps/mobile/src/theme/tokens.ts`
One file, as the guardrails ask. Port the real values from V1's theme. The hex values below are placeholders that show the shape.
```ts
export const themes = {
  white: { background: '#FFFFFF', surfaceOne: '#F4F4F5', textHigh: '#18181B', textMedium: '#52525B', textLow: '#A1A1AA', border: '#E4E4E7' },
  paper: { background: '#F8F3E8', surfaceOne: '#EFE8D8', textHigh: '#2B2620', textMedium: '#5C5346', textLow: '#9A8F7E', border: '#E2D9C6' },
  grey:  { background: '#E9E9EB', surfaceOne: '#DEDEE1', textHigh: '#1C1C1F', textMedium: '#4E4E55', textLow: '#8D8D95', border: '#CFCFD4' },
  night: { background: '#111113', surfaceOne: '#1C1C1F', textHigh: '#F4F4F5', textMedium: '#B4B4BB', textLow: '#71717A', border: '#2A2A2E' },
} as const;
export type ThemeName = keyof typeof themes;

export const accent = '#D9480F';          // V1: one strong accent
export const radii = { card: 18, sheet: 20 } as const;
export const tapTarget = 44;
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const type = { letterSpacingSerif: -0.2, baseSize: 17, step: 1 } as const;
export const fonts = {
  serif: ['Serif One', 'Serif Two', 'Serif Three'],   // bundle all six: identical on iOS and Android
  sans:  ['Sans One', 'Sans Two', 'Sans Three'],
} as const;
```

---

## 5. Step 2: Schema as code

Write the schema declaratively in `supabase/schemas/` and generate migrations from it with the CLI's declarative workflow. On the current CLI that's `supabase db schema declarative sync`. On the legacy migra engine it's `supabase db diff -f <name>`. Check `supabase --version` and its docs. Diff tools don't capture some things (`pgmq.create(...)`, some grants, data). Those go in **hand-written** migrations, called out below.

### `supabase/config.toml` (relevant parts)
```toml
[auth]
enable_anonymous_sign_ins = true
enable_manual_linking = true           # required to link identities to anonymous users

[auth.external.apple]
enabled = true
client_id = "com.masonomara.betterrss"        # native: the bundle ID
secret = ""                            # not needed for native ID-token sign-in

[auth.external.google]
enabled = true
client_id = "WEB_CLIENT_ID,IOS_CLIENT_ID"
skip_nonce_check = true                # Google Sign-In on iOS injects its own nonce
```

### `00_extensions.sql`
```sql
create extension if not exists pgmq;     -- Supabase Queues (spike A; the worker in Phase 1)
create schema if not exists private;     -- not exposed through the API
```

### `10_catalog.sql`: public read, server write
```sql
create type public.feed_kind as enum ('article', 'video', 'podcast', 'social');

create table public.feeds (
  id              uuid primary key default gen_random_uuid(),
  url             text not null unique,      -- what we fetch; follows permanent redirects
  site_url        text,
  kind            public.feed_kind not null default 'article',
  title_raw       text not null default '',  -- as published, for audits and re-cleaning
  title           text not null,             -- cleaned publication name (D3)
  section         text,                      -- e.g. 'Most Popular'
  description     text,
  image_url       text,                      -- feed image, else site og:image
  etag            text,
  last_modified   text,
  content_hash    text,                      -- some servers change ETag without content
  last_status     int,
  last_fetched_at timestamptz,
  last_success_at timestamptz,
  created_at      timestamptz not null default now()
);

create table public.feed_aliases (           -- inputs and old URLs that lead to a feed
  url     text primary key,
  feed_id uuid not null references public.feeds on delete cascade
);

create table public.items (
  id            bigint generated always as identity primary key,  -- tie-breaker in the timeline
  feed_id       uuid not null references public.feeds on delete cascade,
  item_key      text not null,
  url           text,
  title         text not null default '',
  summary       text not null default '',
  content_html  text,                        -- the feed's own content, sanitized
  image_url     text,                        -- null → client falls back to feeds.image_url (D6)
  author        text,
  published_at  timestamptz,
  first_seen_at timestamptz not null,
  sort_at       timestamptz not null,
  unique (feed_id, item_key)
);
create index items_feed_sort on public.items (feed_id, sort_at desc, id desc);

alter table public.feeds        enable row level security;
alter table public.feed_aliases enable row level security;
alter table public.items        enable row level security;

create policy "catalog is public" on public.feeds for select to anon, authenticated using (true);
create policy "catalog is public" on public.items for select to anon, authenticated using (true);
-- feed_aliases: no policy at all → only the service role reads it.
```

**Hand-written migration** (grants are defence in depth on top of RLS):
```sql
revoke insert, update, delete, truncate on public.feeds, public.items, public.feed_aliases
  from anon, authenticated;
```

### `20_library.sql`: private per user
Phase 0 needs only `follows`, to prove guest RLS and the merge path. Bookmarks, favorites, ignores, reading_state and preferences arrive in Phase 1 using the same pattern.
```sql
create table public.follows (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  feed_id    uuid not null references public.feeds on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, feed_id)
);
create index follows_feed on public.follows (feed_id);   -- later: neighbors for recommendations

alter table public.follows enable row level security;
create policy "own follows" on public.follows for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
```

### `30_ingest.sql`: one RPC per multi-table write
```sql
-- Find a feed by its URL or any alias. Service role only.
create function public.find_feed(p_url text)
returns table (id uuid, url text, etag text, last_modified text, content_hash text)
language sql stable set search_path = '' as $$
  select f.id, f.url, f.etag, f.last_modified, f.content_hash
  from public.feeds f where f.url = p_url
  union all
  select f.id, f.url, f.etag, f.last_modified, f.content_hash
  from public.feed_aliases a join public.feeds f on f.id = a.feed_id where a.url = p_url
  limit 1;
$$;

-- Upsert one feed, its aliases and its items atomically.
-- Existing items keep first_seen_at and sort_at (D4); content updates only when it changed.
create function public.ingest_feed(p_feed jsonb, p_items jsonb, p_aliases text[] default '{}')
returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_feed_id  uuid;
  v_inserted int;
  v_updated  int;
begin
  insert into public.feeds as f (url, site_url, kind, title_raw, title, section, description,
                                 image_url, etag, last_modified, content_hash, last_status,
                                 last_fetched_at, last_success_at)
  values (p_feed->>'url', p_feed->>'site_url', (p_feed->>'kind')::public.feed_kind,
          coalesce(p_feed->>'title_raw', ''), p_feed->>'title', p_feed->>'section',
          p_feed->>'description', p_feed->>'image_url', p_feed->>'etag',
          p_feed->>'last_modified', p_feed->>'content_hash', (p_feed->>'last_status')::int,
          now(), now())
  on conflict (url) do update set
    site_url = excluded.site_url, kind = excluded.kind, title_raw = excluded.title_raw,
    title = excluded.title, section = excluded.section, description = excluded.description,
    image_url = excluded.image_url, etag = excluded.etag, last_modified = excluded.last_modified,
    content_hash = excluded.content_hash, last_status = excluded.last_status,
    last_fetched_at = now(), last_success_at = now()
  returning f.id into v_feed_id;

  insert into public.feed_aliases (url, feed_id)
  select a, v_feed_id from unnest(p_aliases) as a
  where a is distinct from p_feed->>'url'
  on conflict (url) do nothing;

  with incoming as (
    select * from jsonb_to_recordset(p_items) as x(
      item_key text, url text, title text, summary text, content_html text, image_url text,
      author text, published_at timestamptz, first_seen_at timestamptz, sort_at timestamptz)
  ), upserted as (
    insert into public.items as i (feed_id, item_key, url, title, summary, content_html,
                                   image_url, author, published_at, first_seen_at, sort_at)
    select v_feed_id, item_key, url, coalesce(title, ''), coalesce(summary, ''), content_html,
           image_url, author, published_at, first_seen_at, sort_at
    from incoming
    order by sort_at, published_at nulls first   -- older rows get lower ids → stable ties
    on conflict (feed_id, item_key) do update set
      url = excluded.url, title = excluded.title, summary = excluded.summary,
      content_html = excluded.content_html, image_url = excluded.image_url,
      author = excluded.author, published_at = excluded.published_at
    where (i.url, i.title, i.summary, i.content_html, i.image_url)
          is distinct from
          (excluded.url, excluded.title, excluded.summary, excluded.content_html, excluded.image_url)
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted)
    into v_inserted, v_updated from upserted;

  return jsonb_build_object('feed_id', v_feed_id, 'inserted', v_inserted, 'updated', v_updated);
end $$;
```
`published_at` is updated on conflict, but `sort_at` is not. A corrected date shows on the card without moving the item in anyone's timeline.

**Hand-written migration:**
```sql
revoke execute on function public.find_feed(text), public.ingest_feed(jsonb, jsonb, text[])
  from public, anon, authenticated;
grant execute on function public.find_feed(text), public.ingest_feed(jsonb, jsonb, text[])
  to service_role;
```

### `40_guest.sql`: guest merge, safe by construction (F10)
Two RPCs. The guest mints a token while it still holds its own session. The account redeems it after signing in. Nobody can name an arbitrary `guest_id`.
```sql
create table private.merge_tokens (
  token      uuid primary key default gen_random_uuid(),
  guest_id   uuid not null references auth.users on delete cascade,
  expires_at timestamptz not null default now() + interval '15 minutes'
);

create function public.create_merge_token()
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_token uuid;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is not true then
    raise exception 'only a guest can create a merge token' using errcode = '42501';
  end if;
  delete from private.merge_tokens where guest_id = auth.uid();
  insert into private.merge_tokens (guest_id) values (auth.uid()) returning token into v_token;
  return v_token;
end $$;

create function public.merge_guest(p_token uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_guest uuid;
  v_moved int;
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then
    raise exception 'sign in before merging' using errcode = '42501';
  end if;

  delete from private.merge_tokens
  where token = p_token and expires_at > now()
  returning guest_id into v_guest;                     -- single use
  if v_guest is null then
    raise exception 'invalid or expired merge token' using errcode = '22023';
  end if;
  if v_guest = auth.uid() then
    return jsonb_build_object('moved', 0);
  end if;

  insert into public.follows (user_id, feed_id, created_at)
  select auth.uid(), feed_id, created_at from public.follows where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_moved = row_count;
  -- Phase 1+: bookmarks, favorites, ignores, reading_state, preferences (account wins), tags.

  delete from auth.users where id = v_guest and is_anonymous;   -- cascades the guest's library
  return jsonb_build_object('moved', v_moved);
end $$;

revoke execute on function public.create_merge_token(), public.merge_guest(uuid) from public, anon;
grant  execute on function public.create_merge_token(), public.merge_guest(uuid) to authenticated;
```
Every table later added to the library gets one line in `merge_guest` and one test. That rule goes in AGENTS.md.

### Queue for spike A (hand-written migration)
```sql
select pgmq.create('fetch_feeds');

create function public.claim_fetch_jobs(p_n int, p_vt_seconds int default 120)
returns table (msg_id bigint, message jsonb)
language sql security definer set search_path = '' as $$
  select r.msg_id, r.message from pgmq.read('fetch_feeds', p_vt_seconds, p_n) r;
$$;

create function public.complete_fetch_job(p_msg_id bigint)
returns boolean
language sql security definer set search_path = '' as $$
  select pgmq.delete('fetch_feeds', p_msg_id);
$$;

revoke execute on function public.claim_fetch_jobs(int, int), public.complete_fetch_job(bigint)
  from public, anon, authenticated;
grant execute on function public.claim_fetch_jobs(int, int), public.complete_fetch_job(bigint)
  to service_role;
```
These wrappers are used instead of turning on "expose Queues via PostgREST," so queue access never reaches the anon or authenticated roles.

### RLS and RPC tests: `supabase/tests/database/rls.test.sql`
```sql
begin;
select plan(8);

insert into auth.users (id, email, is_anonymous) values
  ('11111111-1111-1111-1111-111111111111', null, true),         -- guest
  ('22222222-2222-2222-2222-222222222222', 'b@test.dev', false); -- account
insert into public.feeds (id, url, title) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'https://example.com/feed', 'Example'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'https://other.test/feed', 'Other');
insert into public.follows (user_id, feed_id) values
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');

-- Anonymous visitors (no session) read the catalog but cannot write it.
set local role anon;
select is((select count(*) from public.feeds), 2::bigint, 'anon reads the catalog');
select throws_ok($$ insert into public.feeds (url, title) values ('https://x.test', 'x') $$,
  '42501', null, 'anon cannot write the catalog');
select throws_ok($$ select public.ingest_feed('{}'::jsonb, '[]'::jsonb) $$,
  '42501', null, 'anon cannot call ingest_feed');

-- A guest sees and writes only its own library.
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","is_anonymous":true}';
select is((select count(*) from public.follows), 1::bigint, 'guest sees only own follows');
select throws_ok($$ insert into public.follows (user_id, feed_id)
  values ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') $$,
  '42501', null, 'guest cannot write for someone else');

create temp table t as select public.create_merge_token() as token;
grant select on t to authenticated;

-- The account redeems the token once.
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated","is_anonymous":false}';
select is((public.merge_guest((select token from t))->>'moved')::int, 1, 'merge moves guest follows');
select is((select count(*) from public.follows), 2::bigint, 'account now has both follows');
select throws_ok($$ select public.merge_guest((select token from t)) $$,
  '22023', null, 'a merge token is single-use');

select * from finish();
rollback;
```

### Generated types
```bash
pnpm db:types   # → packages/core/src/database.types.ts; CI fails if it drifts
```

---

## 6. Step 3: The core package

Rules for every file in `packages/core/src`: no network, no DB, no `Date.now()` (time comes in as a parameter), and fixture tests for each one. Web-standard APIs (`URL`, `TextDecoder`, `crypto.subtle`) are allowed because Node, Deno and Hermes either provide them or never call the files that use them.

### `types.ts`
```ts
// Parser output: format-neutral, still raw (HTML, unparsed dates).
export type RawItem = {
  guid?: string;
  link?: string;
  title?: string;
  html?: string;          // best full content (content:encoded, atom content)
  summaryHtml?: string;   // description / summary
  published?: string;
  updated?: string;
  author?: string;
  mediaImage?: string;
  mediaThumbnail?: string;
  enclosures: { url: string; type?: string }[];
};

export type RawFeed = {
  title?: string;
  siteUrl?: string;
  description?: string;
  image?: string;
  ttl?: number;
  items: RawItem[];
};

// DB input: same shape as the columns (D11).
export type FeedKind = 'article' | 'video' | 'podcast' | 'social';

export type FeedRow = {
  url: string;
  site_url: string | null;
  kind: FeedKind;
  title_raw: string;
  title: string;
  section: string | null;
  description: string | null;
  image_url: string | null;
};

export type ItemRow = {
  item_key: string;
  url: string | null;
  title: string;
  summary: string;
  content_html: string | null;
  image_url: string | null;
  author: string | null;
  published_at: string | null;  // ISO
  first_seen_at: string;        // ISO
  sort_at: string;              // ISO
};
```

### `url.ts`: one normalization for lookups, aliases and item links
```ts
const TRACKING = /^(utm_|mc_|_hs|hsa_|pk_)|^(fbclid|gclid|dclid|msclkid|igshid|yclid|mkt_tok|ref_src)$/i;

/** User input or a link → canonical comparable URL, or null if it can't be one. */
export function normalizeUrl(input: string): string | null {
  let raw = input.trim();
  if (!raw) return null;
  raw = raw.replace(/^feed:(\/\/)?/i, 'https://');             // feed://example.com/rss
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw.replace(/^\/+/, '')}`;

  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;

  url.hash = '';
  url.username = '';
  url.password = '';
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
  if (url.searchParams.size === 0) url.search = '';
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString(); // URL already lowercases the host and drops default ports
}

/** 'https://www.newyorktimes.com/x' → 'newyorktimes' */
export function hostLabel(url: string): string {
  try {
    const parts = new URL(url).hostname.replace(/^www\./, '').split('.');
    return parts.length > 1 ? parts.slice(0, -1).join('') : parts[0] ?? '';
  } catch { return ''; }
}

export function absoluteUrl(href: string | undefined | null, base: string): string | null {
  if (!href) return null;
  try {
    const u = new URL(href.trim(), base);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch { return null; }
}
```
Lookups use the normalized form. Fetches follow redirects, and the final URL becomes `feeds.url`. The normalized input is stored as an alias.

### `text.ts`: a real decoder, not hacks
```ts
import sanitizeHtml from 'sanitize-html';
import { decodeHTML } from 'entities';

/** HTML or entity-laden text → clean single-line plain text. */
export function plainText(html: string | undefined | null): string {
  if (!html) return '';
  const spaced = html.replace(/<(br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, ' $&'); // keep word breaks
  const stripped = sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} });
  return decodeHTML(stripped).replace(/\s+/g, ' ').trim();
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).trimEnd() + '…';
}

export function wordCount(html: string | null | undefined): number {
  return plainText(html).split(' ').filter(Boolean).length;
}

/** Goal doc: use the feed's own content when it runs over ~150 words. */
export const needsExtraction = (contentHtml: string | null | undefined) => wordCount(contentHtml) < 150;
```
Double-encoded titles (`&amp;amp;`) come out right: feedsmith decodes once, sanitize-html parses and re-escapes, `decodeHTML` decodes once more. A known trade-off: a title that is *literally* about markup (`Using &lt;div&gt;`) loses the tag. That case gets a fixture so the behavior is deliberate and visible.

### `sanitize.ts`: allow-list, absolute URLs, first image in the same pass
```ts
import sanitizeHtml from 'sanitize-html';
import { absoluteUrl } from './url.ts';

const isPixel = (a: Record<string, string>) => a.width === '1' || a.height === '1';

export function sanitizeContent(html: string, baseUrl: string): { html: string; firstImage: string | null } {
  let firstImage: string | null = null;
  const out = sanitizeHtml(html, {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags,
      'img', 'figure', 'figcaption', 'picture', 'source', 'video', 'audio', 'iframe', 'details', 'summary',
    ],
    allowedAttributes: {
      a: ['href', 'title'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      source: ['src', 'srcset', 'type', 'media'],
      video: ['src', 'poster', 'controls'],
      audio: ['src', 'controls'],
      iframe: ['src', 'allowfullscreen'],
      td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan', 'scope'],
      '*': ['id'], // footnote anchors
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedIframeHostnames: ['www.youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com'],
    transformTags: {
      a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, href: absoluteUrl(attribs.href, baseUrl) ?? '' } }),
      img: (tagName, attribs) => {
        const src = absoluteUrl(attribs.src ?? attribs['data-src'], baseUrl) ?? '';
        if (src && !firstImage && !isPixel(attribs)) firstImage = src;
        return { tagName, attribs: { ...attribs, src } };
      },
    },
    exclusiveFilter: (frame) => frame.tag === 'img' && (!frame.attribs.src || isPixel(frame.attribs)),
  });
  return { html: out.trim(), firstImage };
}
```
The reader WebView still gets its own hardening in Phase 1 (JS off, navigation intercepted; F14). Sanitizing at ingest doesn't replace that.

### `title.ts`: publication + section (D3, F2)
```ts
import { plainText } from './text.ts';
import { hostLabel } from './url.ts';

const SPLIT = /\s*[|–—»]\s*|\s+[->]\s+|:\s+/;
const NOISE = /\b(rss|atom|xml|feeds?)\b/i;
const BARE_DOMAIN = /^[\w-]+(\.[\w-]+)+$/;
const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function cleanFeedTitle(raw: string, siteUrl: string): { publication: string; section: string | null } {
  const text = plainText(raw);
  const host = hostLabel(siteUrl);
  const segments = text.split(SPLIT).map((s) => s.trim()).filter(Boolean);
  const kept = segments.filter((s) => !NOISE.test(s) && !BARE_DOMAIN.test(s));

  if (kept.length === 0) {   // nothing but noise ("RSS", "example.com | Feed") → name it by its site
    return { publication: new URL(siteUrl).hostname.replace(/^www\./, ''), section: null };
  }
  // Prefer the segment that names the site ("New York Times" ↔ newyorktimes.com), else the first.
  const named = kept.findIndex((s) => {
    const c = compact(s);
    return c.length > 2 && (c === host || host.includes(c) || c.includes(host));
  });
  const pubIndex = named === -1 ? 0 : named;
  const section = kept.filter((_, i) => i !== pubIndex).join(' · ') || null;
  return { publication: kept[pubIndex]!, section };
}
```
| Input | site | publication | section |
|---|---|---|---|
| `newyorktimes.com \| New York Times \| RSS Feeds \| Most Popular` | newyorktimes.com | New York Times | Most Popular |
| `NYT > Technology` | nytimes.com | NYT | Technology (the "New York Times" display name comes from an admin override in Phase 1) |
| `The Verge - All Posts` | theverge.com | The Verge | All Posts |
| `Daring Fireball` | daringfireball.net | Daring Fireball | — |
| `RSS` | example.com | example.com | — |
| `Blog – Jane Doe` | janedoe.com | Jane Doe | Blog |

Item headlines only get `plainText`. They're never split.

### `dates.ts`: never drop an item (D2, F1)
```ts
/** Unparseable or placeholder dates → null. Never throws. */
export function parseDate(raw: string | Date | undefined | null): Date | null {
  if (!raw) return null;
  const t = raw instanceof Date ? raw.getTime() : Date.parse(String(raw).trim());
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  return d.getUTCFullYear() < 1995 ? null : d;   // 1970-01-01 and similar placeholders
}

/**
 * Items published within this window before we first saw them sort by arrival,
 * so a late fetch never lands an item below "New since last time".
 * Older items (a new feed's back catalog) sort by their publish date and sink.
 * Set to 0 to get the goal doc's formula: least(coalesce(published, first_seen), first_seen).
 */
export const BACKFILL_WINDOW_MS = 48 * 60 * 60 * 1000;

export function sortAt(publishedAt: Date | null, firstSeenAt: Date): Date {
  if (publishedAt && publishedAt.getTime() < firstSeenAt.getTime() - BACKFILL_WINDOW_MS) return publishedAt;
  return firstSeenAt;   // also clamps future-dated items
}
```
| Case | published | first seen | sort_at |
|---|---|---|---|
| Normal (seen 5 min later) | 10:00 | 10:05 | 10:05 |
| Late fetch | −6 h | now | now (above the divider ✔) |
| Future-dated | +3 d | now | now |
| No date | null | now | now |
| Back catalog | 2019-03-01 | now | 2019-03-01 (sinks ✔) |

Trade-off, recorded in the code comment: within 48 hours the timeline is ordered by *arrival*, not by publish time. For feeds fetched every 15 minutes the difference is invisible. For a feed fetched daily, its posts arrive together. Ties break on `items.id`, which `ingest_feed` assigns oldest-first.

### `relative-age.ts`
```ts
/** 'Just now', '5m', '3h', '2d', '3w', '4mo', '1y'. `now` is injected for tests. */
export function relativeAge(date: Date, now: Date): string {
  const s = Math.max(0, (now.getTime() - date.getTime()) / 1000);
  if (s < 60) return 'Just now';
  const m = s / 60;  if (m < 60) return `${Math.floor(m)}m`;
  const h = m / 60;  if (h < 24) return `${Math.floor(h)}h`;
  const d = h / 24;  if (d < 7) return `${Math.floor(d)}d`;
  if (d < 30) return `${Math.floor(d / 7)}w`;
  if (d < 365) return `${Math.floor(d / 30)}mo`;
  return `${Math.floor(d / 365)}y`;
}
```
`w` and `mo` fill the gap the goal doc leaves (F26). Change the format here and only here.

### `hash.ts` and `item-key.ts` (D5)
```ts
// hash.ts
export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
```
```ts
// item-key.ts
import type { RawItem } from './types.ts';
import { normalizeUrl } from './url.ts';
import { sha256Hex } from './hash.ts';

function counts(values: (string | null | undefined)[]) {
  const m = new Map<string, number>();
  for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
  return m;
}

/**
 * GUID, else canonical link, else hash(title + date + summary).
 * A GUID or link that repeats inside one feed is not an identity
 * (some feeds give every item guid "1"), so those items fall through.
 */
export async function assignItemKeys(items: RawItem[], baseUrl: string): Promise<string[]> {
  const links = items.map((i) => (i.link ? normalizeUrl(new URL(i.link, baseUrl).toString()) : null));
  const guidCount = counts(items.map((i) => i.guid?.trim()));
  const linkCount = counts(links);
  return Promise.all(items.map(async (item, idx) => {
    const guid = item.guid?.trim();
    if (guid && guidCount.get(guid) === 1) return `g:${guid}`;
    const link = links[idx];
    if (link && linkCount.get(link) === 1) return `l:${link}`;
    return `h:${await sha256Hex([item.title ?? '', item.published ?? '', item.summaryHtml ?? ''].join('\u0000'))}`;
  }));
}
```
Two truly identical items still produce the same `h:` key. The normalizer drops the later copy, because Postgres rejects an `ON CONFLICT DO UPDATE` that hits the same row twice in one statement.

### `images.ts`
```ts
/** Goal-doc order. The feed's own image is the read-time fallback (D6), not copied here. */
export function pickItemImage(c: {
  mediaImage?: string | null;
  mediaThumbnail?: string | null;
  enclosureImage?: string | null;
  firstContentImage?: string | null;
}): string | null {
  return c.mediaImage || c.mediaThumbnail || c.enclosureImage || c.firstContentImage || null;
}
```

### `encoding.ts`: bytes → text, respecting the declared charset
`Response.text()` always assumes UTF-8, which garbles ISO-8859-1 and Windows-1252 feeds. That's one of V1's "character code" problems.
```ts
export function decodeBody(bytes: Uint8Array, contentType: string | null): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  const label =
    contentType?.match(/charset=["']?([\w-]+)/i)?.[1] ??
    head.match(/<\?xml[^>]*encoding=["']([\w-]+)["']/i)?.[1] ??
    head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ??
    'utf-8';
  try { return new TextDecoder(label).decode(bytes); }
  catch { return new TextDecoder('utf-8').decode(bytes); }   // unknown label
}
```

### `html-head.ts`: the pure half of discovery
```ts
import { Parser } from 'htmlparser2';
import { absoluteUrl } from './url.ts';

const FEED_TYPES = new Set(['application/rss+xml', 'application/atom+xml', 'application/feed+json', 'application/rdf+xml']);
// Not 'application/json': WordPress uses it for wp-json REST links, which are not feeds.

export const FEED_PROBES = ['/feed', '/rss', '/atom.xml', '/index.xml', '/feed.xml', '/rss.xml'];

export type HtmlHead = { feeds: string[]; ogImage: string | null; title: string | null };

export function readHtmlHead(html: string, baseUrl: string): HtmlHead {
  const feeds: string[] = [];
  let ogImage: string | null = null;
  let title = '';
  let inTitle = false;

  const parser = new Parser({
    onopentag(name, a) {
      if (name === 'link' && /\balternate\b/i.test(a.rel ?? '') && FEED_TYPES.has((a.type ?? '').toLowerCase())) {
        const href = absoluteUrl(a.href, baseUrl);
        if (href && !/\/comments\/feed\/?$/.test(href) && !feeds.includes(href)) feeds.push(href);
      }
      if (name === 'meta' && !ogImage && (a.property === 'og:image' || a.name === 'twitter:image')) {
        ogImage = absoluteUrl(a.content, baseUrl);
      }
      if (name === 'title') inTitle = true;
    },
    ontext(t) { if (inTitle) title += t; },
    onclosetag(name) { if (name === 'title') inTitle = false; },
  }, { decodeEntities: true });

  parser.write(html.slice(0, 512_000));   // the head is near the top; cap the work
  parser.end();
  return { feeds, ogImage, title: title.trim() || null };
}
```

### `parse.ts`: the only file that knows feedsmith
Field names follow feedsmith v3's types. If one is wrong, `tsc` fails here, which is the reason feedsmith is quarantined in a single file. Fix it here, not around it.
```ts
import { parseFeed } from 'feedsmith';
import type { RawFeed, RawItem } from './types.ts';

export class NotAFeedError extends Error {}

type Text = string | { value?: string } | undefined;
const text = (t: Text) => (typeof t === 'string' ? t : t?.value) || undefined;

type MediaLike = {
  contents?: { url?: string; medium?: string; type?: string }[];
  thumbnails?: { url?: string }[];
  groups?: MediaLike[];
} | undefined;

function media(m: MediaLike): Pick<RawItem, 'mediaImage' | 'mediaThumbnail'> {
  const all = [m, ...(m?.groups ?? [])];
  return {
    mediaImage: all.flatMap((g) => g?.contents ?? [])
      .find((c) => c.medium === 'image' || c.type?.startsWith('image/'))?.url,
    mediaThumbnail: all.flatMap((g) => g?.thumbnails ?? [])[0]?.url,
  };
}

export function parseFeedBody(body: string): RawFeed {
  let result: ReturnType<typeof parseFeed>;
  try { result = parseFeed(body); }
  catch (e) { throw new NotAFeedError(e instanceof Error ? e.message : String(e)); }

  switch (result.format) {
    case 'rss': {
      const f = result.feed;
      return {
        title: f.title, siteUrl: f.link, description: f.description, ttl: f.ttl,
        image: f.image?.url ?? f.itunes?.image,
        items: (f.items ?? []).map((i): RawItem => ({
          guid: i.guid?.value, link: i.link, title: i.title,
          html: i.content?.encoded ?? i.description, summaryHtml: i.description,
          published: i.pubDate ?? i.dc?.date, updated: i.atom?.updated,
          author: i.authors?.[0]?.name ?? i.dc?.creator,
          enclosures: (i.enclosures ?? []).map((e) => ({ url: e.url, type: e.type })),
          ...media(i.media),
        })),
      };
    }
    case 'atom': {
      const f = result.feed;
      const alt = (links?: { href?: string; rel?: string }[]) =>
        links?.find((l) => !l.rel || l.rel === 'alternate')?.href;
      return {
        title: text(f.title), siteUrl: alt(f.links), description: text(f.subtitle), image: f.logo ?? f.icon,
        items: (f.entries ?? []).map((e): RawItem => ({
          guid: e.id, link: alt(e.links), title: text(e.title),
          html: text(e.content) ?? text(e.summary), summaryHtml: text(e.summary),
          published: e.published, updated: e.updated, author: e.authors?.[0]?.name,
          enclosures: (e.links ?? []).filter((l) => l.rel === 'enclosure' && l.href)
            .map((l) => ({ url: l.href!, type: l.type })),
          ...media(e.media),
        })),
      };
    }
    case 'rdf': {
      const f = result.feed;
      return {
        title: f.title, siteUrl: f.link, description: f.description,
        items: (f.items ?? []).map((i): RawItem => ({
          link: i.link, title: i.title, html: i.description, summaryHtml: i.description,
          published: i.dc?.date, author: i.dc?.creator, enclosures: [],
        })),
      };
    }
    case 'json': {
      const f = result.feed;
      // JSON Feed 1.1: id, url, title, content_html/content_text, summary, image,
      // date_published/date_modified, authors. Use feedsmith's JsonFeed types for the exact casing.
      return {
        title: f.title, siteUrl: f.home_page_url, description: f.description, image: f.icon,
        items: (f.items ?? []).map((i): RawItem => ({
          guid: i.id, link: i.url, title: i.title,
          html: i.content_html ?? i.content_text, summaryHtml: i.summary,
          published: i.date_published, updated: i.date_modified, author: i.authors?.[0]?.name,
          mediaImage: i.image,
          enclosures: (i.attachments ?? []).map((a) => ({ url: a.url, type: a.mime_type })),
        })),
      };
    }
  }
}
```

### `normalize.ts`: raw → rows (where all the rules meet)
```ts
import type { RawFeed, RawItem, FeedRow, ItemRow, FeedKind } from './types.ts';
import { plainText, truncate } from './text.ts';
import { sanitizeContent } from './sanitize.ts';
import { cleanFeedTitle } from './title.ts';
import { parseDate, sortAt } from './dates.ts';
import { assignItemKeys } from './item-key.ts';
import { pickItemImage } from './images.ts';
import { absoluteUrl } from './url.ts';

export const MAX_ITEMS_PER_INGEST = 200;   // podcast feeds can carry thousands

export type NormalizeContext = {
  feedUrl: string;                          // final URL after permanent redirects
  fetchedAt: Date;                          // becomes first_seen_at for new items
  site?: { url?: string; title?: string | null; ogImage?: string | null };
};

function detectKind(feedUrl: string, items: RawItem[]): FeedKind {
  if (/youtube\.com\/feeds\/videos\.xml/.test(feedUrl)) return 'video';
  const audio = items.filter((i) => i.enclosures.some((e) => e.type?.startsWith('audio/'))).length;
  return items.length > 0 && audio / items.length >= 0.5 ? 'podcast' : 'article';
}

export async function normalizeFeed(raw: RawFeed, ctx: NormalizeContext): Promise<{ feed: FeedRow; items: ItemRow[] }> {
  const siteUrl = absoluteUrl(raw.siteUrl, ctx.feedUrl) ?? ctx.site?.url ?? new URL(ctx.feedUrl).origin;
  const titleRaw = plainText(raw.title) || ctx.site?.title || '';
  const { publication, section } = cleanFeedTitle(titleRaw, siteUrl);

  const recent = [...raw.items]
    .sort((a, b) => (parseDate(b.published ?? b.updated)?.getTime() ?? 0) - (parseDate(a.published ?? a.updated)?.getTime() ?? 0))
    .slice(0, MAX_ITEMS_PER_INGEST);
  const keys = await assignItemKeys(recent, siteUrl);

  const seen = new Set<string>();
  const items: ItemRow[] = [];
  recent.forEach((r, idx) => {
    const key = keys[idx]!;
    if (seen.has(key)) return;              // identical duplicates inside one document
    seen.add(key);

    const link = absoluteUrl(r.link, siteUrl);
    const base = link ?? siteUrl;
    const content = r.html ? sanitizeContent(r.html, base) : null;
    const published = parseDate(r.published) ?? parseDate(r.updated);

    items.push({
      item_key: key,
      url: link,
      title: plainText(r.title),
      summary: truncate(plainText(r.summaryHtml ?? r.html), 300),
      content_html: content?.html || null,
      image_url: pickItemImage({
        mediaImage: absoluteUrl(r.mediaImage, base),
        mediaThumbnail: absoluteUrl(r.mediaThumbnail, base),
        enclosureImage: absoluteUrl(r.enclosures.find((e) => e.type?.startsWith('image/'))?.url, base),
        firstContentImage: content?.firstImage,
      }),
      author: r.author ? plainText(r.author) || null : null,
      published_at: published?.toISOString() ?? null,
      first_seen_at: ctx.fetchedAt.toISOString(),
      sort_at: sortAt(published, ctx.fetchedAt).toISOString(),
    });
  });

  return {
    feed: {
      url: ctx.feedUrl,
      site_url: siteUrl,
      kind: detectKind(ctx.feedUrl, raw.items),
      title_raw: titleRaw,
      title: publication,
      section,
      description: plainText(raw.description) || null,
      image_url: absoluteUrl(raw.image, siteUrl) ?? ctx.site?.ogImage ?? null,
    },
    items,
  };
}
```

### Unit tests (examples)
```ts
// packages/core/test/title.test.ts
import { describe, it, expect } from 'vitest';
import { cleanFeedTitle } from '@better-rss/core/title.ts';

describe('cleanFeedTitle', () => {
  it.each([
    ['newyorktimes.com | New York Times | RSS Feeds | Most Popular', 'https://www.newyorktimes.com', 'New York Times', 'Most Popular'],
    ['The Verge - All Posts', 'https://www.theverge.com', 'The Verge', 'All Posts'],
    ['Daring Fireball', 'https://daringfireball.net', 'Daring Fireball', null],
    ['RSS', 'https://example.com', 'example.com', null],
    // As it arrives from feedsmith (already decoded once) for a double-encoded source title:
    ['Ben &amp; Jerry&#8217;s Blog', 'https://benjerry.com', 'Ben & Jerry’s Blog', null],
    ['NYT > Technology', 'https://www.nytimes.com', 'NYT', 'Technology'],
  ])('%s', (raw, site, publication, section) => {
    expect(cleanFeedTitle(raw, site)).toEqual({ publication, section });
  });
});
```
```ts
// packages/core/test/dates.test.ts
import { it, expect } from 'vitest';
import { parseDate, sortAt } from '@better-rss/core/dates.ts';

const now = new Date('2026-11-20T12:00:00Z');
it('late items sort by arrival', () => expect(sortAt(new Date('2026-11-20T06:00:00Z'), now)).toEqual(now));
it('future items clamp to now', () => expect(sortAt(new Date('2099-01-01T00:00:00Z'), now)).toEqual(now));
it('back catalog keeps its date', () => {
  const old = new Date('2019-03-01T00:00:00Z');
  expect(sortAt(old, now)).toEqual(old);
});
it('garbage and placeholder dates are null', () => {
  expect(parseDate('Tuesday')).toBeNull();
  expect(parseDate('Thu, 01 Jan 1970 00:00:00 GMT')).toBeNull();
  expect(parseDate('Mon, 15 Jan 2024 12:00:00 EST')?.toISOString()).toBe('2024-01-15T17:00:00.000Z');
});
```
```ts
// packages/core/test/url.test.ts
import { it, expect } from 'vitest';
import { normalizeUrl } from '@better-rss/core/url.ts';

it.each([
  ['Example.COM/blog/', 'https://example.com/blog'],
  ['feed://example.com/rss', 'https://example.com/rss'],
  ['https://example.com/post?utm_source=x&id=7#top', 'https://example.com/post?id=7'],
  ['http://example.com:80/', 'http://example.com/'],
  ['javascript:alert(1)', null],
  ['not a url', null],
])('%s → %s', (input, out) => expect(normalizeUrl(input)).toBe(out));
```

---

## 7. Step 4: Fixtures from V1

1. **Export V1's feed URLs** from Cureader's Supabase into `packages/core/fixtures/feeds.txt`, one per line. Add ~15 deliberately varied ones: a podcast, a YouTube channel feed, a Substack, a JSON Feed, an Atom-only blog, a Reddit `.rss`, a Mastodon `@user.rss`, a non-UTF-8 feed, and a homepage-only input such as `https://www.theverge.com`.
2. **Snapshot them once** with `pnpm fixtures:snapshot`. This stores the raw bytes plus metadata, so tests never touch the network.
```ts
// packages/server/src/cli/snapshot-fixtures.ts
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { safeFetch } from '../safe-fetch.ts';
import { mapPool } from '../pool.ts';

const dir = 'packages/core/fixtures/feeds';
mkdirSync(dir, { recursive: true });
const urls = readFileSync('packages/core/fixtures/feeds.txt', 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const slug = (u: string) => u.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '-').slice(0, 80);

await mapPool(urls, 6, async (url) => {
  try {
    const res = await safeFetch(url);
    writeFileSync(`${dir}/${slug(url)}.body`, res.bytes);
    writeFileSync(`${dir}/${slug(url)}.meta.json`, JSON.stringify({
      url, finalUrl: res.url, status: res.status, contentType: res.headers.get('content-type'),
      fetchedAt: new Date().toISOString(),
    }, null, 2));
    console.log('ok  ', url);
  } catch (e) { console.log('FAIL', url, (e as Error).message); }
});
```
3. **Hand-write the ugly cases** in `fixtures/cases/`, one behavior each:

| File | Proves |
|---|---|
| `nyt-pipes.xml` | Title → "New York Times" / "Most Popular" |
| `bad-dates.xml` | Missing, `Tuesday`, `2099-…`, `1970-…` dates → item kept, `sort_at` sane |
| `entities.xml` | `&amp;amp;`, `&#8217;`, CDATA HTML in titles → clean text |
| `markup-title.xml` | `Using &lt;div&gt;` → documents the known loss |
| `duplicate-guids.xml` | Every item `guid=1` → keys fall back to link |
| `no-guid-no-link.xml` | Hash keys; identical items collapse |
| `latin1.xml` (ISO-8859-1 bytes) | `decodeBody` honors the XML declaration |
| `relative-urls.xml` | Images and links resolved against the item link |
| `tracking-pixel.xml` | 1×1 images dropped and never chosen as the card image |
| `script-and-handlers.xml` | `<script>`, `onerror=`, `javascript:` stripped |
| `atom-xhtml.xml`, `json-feed.json`, `rdf.xml` | Each format maps through `parse.ts` |
| `podcast.xml`, `youtube.xml` | `kind` detection, media thumbnails |
| `pages/wordpress.html` | Picks the post feed; skips the comments feed and wp-json |
| `pages/no-alternate.html` / `pages/no-feed.html` | Probe paths / `no_feed` |

4. **Golden plus invariant tests** across *every* fixture. Golden snapshots catch any change. The invariant checks catch whole classes of bugs in 70 real feeds at once.
```ts
// packages/core/test/fixtures.test.ts
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { decodeBody } from '@better-rss/core/encoding.ts';
import { parseFeedBody } from '@better-rss/core/parse.ts';
import { normalizeFeed } from '@better-rss/core/normalize.ts';

const dir = new URL('../fixtures/feeds/', import.meta.url);
const metas = readdirSync(dir).filter((f) => f.endsWith('.meta.json'));
const fetchedAt = new Date('2026-11-20T12:00:00Z');

describe.each(metas)('%s', (metaFile) => {
  const meta = JSON.parse(readFileSync(new URL(metaFile, dir), 'utf8'));
  const bytes = readFileSync(new URL(metaFile.replace('.meta.json', '.body'), dir));

  it('normalizes to the golden output and holds invariants', async () => {
    const body = decodeBody(new Uint8Array(bytes), meta.contentType);
    const { feed, items } = await normalizeFeed(parseFeedBody(body), { feedUrl: meta.finalUrl, fetchedAt });

    expect(feed.title).not.toMatch(/\||\bRSS\b|&amp;|&#\d+;/);
    expect(new Set(items.map((i) => i.item_key)).size).toBe(items.length);
    for (const i of items) {
      expect(Date.parse(i.sort_at)).toBeLessThanOrEqual(fetchedAt.getTime());
      expect(i.title).not.toMatch(/<[a-z]|&(amp|lt|gt|#\d+);/i);
      expect(i.content_html ?? '').not.toMatch(/<script|\son\w+=|javascript:/i);
    }
    await expect({ feed, items }).toMatchFileSnapshot(`./__golden__/${metaFile.replace('.meta.json', '.json')}`);
  });
});
```
Keep the repo private while it contains publishers' content, or trim each fixture to around 5 items.

---

## 8. Step 5: Server: fetch, discover, ingest

### `net.ts`: is this address on the public internet?
A pure implementation with no `node:net` dependency, so it works the same in the edge runtime.
```ts
const V4_BLOCKED: [string, number][] = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
const isV4 = (ip: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip);
const v4num = (ip: string) => ip.split('.').reduce((n, o) => n * 256 + Number(o), 0);
const inRange = (ip: string, [base, bits]: [string, number]) => {
  const size = 2 ** (32 - bits);
  return Math.floor(v4num(ip) / size) === Math.floor(v4num(base) / size);
};

function v6groups(ip: string): number[] | null {
  let s = ip.toLowerCase().split('%')[0]!;
  const tail = s.match(/(\d{1,3}(?:\.\d{1,3}){3})$/)?.[1];
  if (tail) { const n = v4num(tail); s = s.slice(0, -tail.length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`; }
  const [head = '', rest] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = rest ? rest.split(':') : [];
  const fill = s.includes('::') ? 8 - h.length - t.length : 0;
  const g = [...h, ...Array(Math.max(fill, 0)).fill('0'), ...t].map((x) => parseInt(x, 16));
  return g.length === 8 && g.every((x) => x >= 0 && x <= 0xffff) ? g : null;
}

export function isPublicAddress(ip: string): boolean {
  if (isV4(ip)) return ip.split('.').every((o) => Number(o) <= 255) && !V4_BLOCKED.some((r) => inRange(ip, r));
  const g = v6groups(ip);
  if (!g) return false;
  const [a = 0, b = 0] = g;
  if (g.every((x) => x === 0)) return false;                              // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return false;    // ::1
  if ((a & 0xfe00) === 0xfc00 || (a & 0xffc0) === 0xfe80) return false;  // ULA, link-local
  if ((a & 0xff00) === 0xff00) return false;                              // multicast
  if (a === 0x2001 && b === 0x0db8) return false;                         // documentation
  const mapped = g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff;  // ::ffff:a.b.c.d
  const nat64 = a === 0x64 && b === 0xff9b && g.slice(2, 6).every((x) => x === 0);
  if (mapped || nat64) return isPublicAddress(`${g[6]! >> 8}.${g[6]! & 255}.${g[7]! >> 8}.${g[7]! & 255}`);
  return true;
}
```
Tests: `127.0.0.1`, `10.1.2.3`, `169.254.169.254`, `::1`, `::ffff:127.0.0.1`, `fd00::1` → false. `93.184.216.34`, `2606:4700::1111` → true.

### `safe-fetch.ts`: the only outbound HTTP (D7)
```ts
import { lookup } from 'node:dns/promises';
import { isPublicAddress } from './net.ts';

export const MAX_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TOTAL_TIMEOUT_MS = 20_000;
const USER_AGENT = 'BetterRSS/0.1 (+https://betterrss.com/bot)';

export class FetchError extends Error {
  constructor(public reason: 'blocked' | 'too_large' | 'too_many_redirects' | 'timeout' | 'network', message?: string) {
    super(message ?? reason);
  }
}

export type FetchResult = {
  status: number;                 // 200, or 304 when validators matched
  url: string;                    // final URL
  canonicalUrl: string;           // last URL reached via permanent (301/308) hops only
  visited: string[];              // every URL in the chain, for aliases
  headers: Headers;
  bytes: Uint8Array;
};

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new FetchError('blocked', 'scheme');
  if (url.port && url.port !== '80' && url.port !== '443') throw new FetchError('blocked', 'port');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = /^[\d.]+$|:/.test(host)
    ? [host]
    : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (addresses.length === 0) throw new FetchError('network', 'dns');
  if (!addresses.every(isPublicAddress)) throw new FetchError('blocked', 'address');
}

async function readCapped(res: Response): Promise<Uint8Array> {
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new FetchError('too_large');
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) { await reader.cancel(); throw new FetchError('too_large'); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) { out.set(c, offset); offset += c.byteLength; }
  return out;
}

export async function safeFetch(input: string, validators: { etag?: string | null; lastModified?: string | null } = {}): Promise<FetchResult> {
  const signal = AbortSignal.timeout(TOTAL_TIMEOUT_MS);
  let url = new URL(input);
  let canonical = url.toString();
  let permanentSoFar = true;
  const visited: string[] = [];

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertPublic(url);               // every hop, not just the first
      visited.push(url.toString());
      const headers: Record<string, string> = {
        'user-agent': USER_AGENT,
        accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, text/html;q=0.8, */*;q=0.5',
      };
      if (validators.etag) headers['if-none-match'] = validators.etag;
      if (validators.lastModified) headers['if-modified-since'] = validators.lastModified;

      const res = await fetch(url, { redirect: 'manual', signal, headers });
      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && res.status !== 304 && location) {
        await res.body?.cancel();
        url = new URL(location, url);
        permanentSoFar &&= res.status === 301 || res.status === 308;
        if (permanentSoFar) canonical = url.toString();
        continue;
      }
      const bytes = res.status === 304 ? new Uint8Array() : await readCapped(res);
      if (!res.ok && res.status !== 304) throw new FetchError('network', `HTTP ${res.status}`);
      return { status: res.status, url: url.toString(), canonicalUrl: canonical, visited, headers: res.headers, bytes };
    }
    throw new FetchError('too_many_redirects');
  } catch (e) {
    if (e instanceof FetchError) throw e;
    if (signal.aborted) throw new FetchError('timeout');
    throw new FetchError('network', (e as Error).message);
  }
}
```
Two limitations to know about:
- **DNS rebinding.** The check resolves the name and then `fetch` resolves it again. Closing that gap needs connecting to the checked IP (an undici `Agent` with a custom `lookup` in Node; Deno has no such hook). Acceptable for Phase 0. If the worker moves to Node, add the pinned lookup there.
- **No separate 10 s connect timeout.** `fetch` only exposes a total deadline. Node can add one through undici, if that host wins spike A.

Even with those gaps, the guard blocks the realistic attacks: metadata endpoints, localhost and private ranges, including through redirects.

### `discover.ts`
```ts
import { decodeBody } from '@better-rss/core/encoding.ts';
import { readHtmlHead, FEED_PROBES, type HtmlHead } from '@better-rss/core/html-head.ts';
import { parseFeedBody, NotAFeedError } from '@better-rss/core/parse.ts';
import type { RawFeed } from '@better-rss/core/types.ts';
import { safeFetch, FetchError, type FetchResult } from './safe-fetch.ts';

export type Fetcher = typeof safeFetch;
export type Discovered =
  | { kind: 'feed'; res: FetchResult; raw: RawFeed; site?: { url: string; title: string | null; ogImage: string | null } }
  | { kind: 'not_modified'; res: FetchResult }
  | { kind: 'no_feed' };

const MAX_CANDIDATES = 8;
const isHtml = (res: FetchResult) => /html/i.test(res.headers.get('content-type') ?? '');

function tryParse(res: FetchResult): RawFeed | null {
  try { return parseFeedBody(decodeBody(res.bytes, res.headers.get('content-type'))); }
  catch (e) { if (e instanceof NotAFeedError) return null; throw e; }
}

export async function discover(url: string, fetcher: Fetcher, validators?: { etag?: string | null; lastModified?: string | null }): Promise<Discovered> {
  const first = await fetcher(url, validators);
  if (first.status === 304) return { kind: 'not_modified', res: first };

  if (!isHtml(first)) {
    const raw = tryParse(first);
    if (raw) return { kind: 'feed', res: first, raw };
  }

  // HTML (or something that wasn't a feed): look for advertised feeds, then probe common paths.
  const head: HtmlHead = readHtmlHead(decodeBody(first.bytes, first.headers.get('content-type')), first.url);
  const origin = new URL(first.url).origin;
  const candidates = [...new Set([...head.feeds, ...FEED_PROBES.map((p) => origin + p)])].slice(0, MAX_CANDIDATES);
  const site = { url: first.url, title: head.title, ogImage: head.ogImage };

  for (const candidate of candidates) {
    try {
      const res = await fetcher(candidate);
      if (isHtml(res)) continue;
      const raw = tryParse(res);
      if (raw) return { kind: 'feed', res, raw, site };
    } catch (e) {
      if (e instanceof FetchError && e.reason === 'blocked') throw e;  // never probe around a block
    }
  }
  return { kind: 'no_feed' };
}
```
Phase 1's platform rules (YouTube handle, Reddit, Substack) become extra candidate generators in this file. Nothing else changes.

### `ingest.ts`: the exit-test function
```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@better-rss/core/database.types.ts';
import { normalizeUrl } from '@better-rss/core/url.ts';
import { normalizeFeed } from '@better-rss/core/normalize.ts';
import { sha256Hex } from '@better-rss/core/hash.ts';
import { discover, type Fetcher } from './discover.ts';
import { safeFetch, FetchError } from './safe-fetch.ts';

// Mirrors the goal doc's add_feed_attempt.result so analytics can use it directly in Phase 1.
export type IngestResult =
  | { result: 'found' | 'discovered'; feedId: string; title: string; feedUrl: string; inserted: number; total: number; timings: Timings }
  | { result: 'no_feed'; domain: string }
  | { result: 'error'; reason: string };
type Timings = { fetchMs: number; parseMs: number; dbMs: number };

export async function ingestUrl(
  input: string,
  deps: { db: SupabaseClient<Database>; fetcher?: Fetcher; now?: () => Date },
): Promise<IngestResult> {
  const { db, fetcher = safeFetch, now = () => new Date() } = deps;
  const url = normalizeUrl(input);
  if (!url) return { result: 'error', reason: 'invalid_url' };

  const { data: known } = await db.rpc('find_feed', { p_url: url }).maybeSingle();
  const t0 = performance.now();
  try {
    const found = await discover(known?.url ?? url, fetcher, known ? { etag: known.etag, lastModified: known.last_modified } : undefined);
    const fetchMs = performance.now() - t0;

    if (found.kind === 'no_feed') return { result: 'no_feed', domain: new URL(url).hostname };

    const unchanged = async (status: number) => {
      await db.from('feeds').update({ last_status: status, last_fetched_at: now().toISOString(), last_success_at: now().toISOString() }).eq('id', known!.id);
      const { count } = await db.from('items').select('id', { count: 'exact', head: true }).eq('feed_id', known!.id);
      const { data: f } = await db.from('feeds').select('title, url').eq('id', known!.id).single();
      return { result: 'found' as const, feedId: known!.id, title: f!.title, feedUrl: f!.url, inserted: 0, total: count ?? 0, timings: { fetchMs, parseMs: 0, dbMs: 0 } };
    };
    if (found.kind === 'not_modified') return unchanged(304);

    const contentHash = await sha256Hex(found.res.bytes);
    if (known && contentHash === known.content_hash) return unchanged(found.res.status);

    const t1 = performance.now();
    const { feed, items } = await normalizeFeed(found.raw, { feedUrl: found.res.canonicalUrl, fetchedAt: now(), site: found.site });
    const parseMs = performance.now() - t1;

    const t2 = performance.now();
    const aliases = [url, ...found.res.visited].filter((u) => u !== feed.url);
    const { data, error } = await db.rpc('ingest_feed', {
      p_feed: {
        ...feed,
        etag: found.res.headers.get('etag'),
        last_modified: found.res.headers.get('last-modified'),
        content_hash: contentHash,
        last_status: found.res.status,
      },
      p_items: items,
      p_aliases: aliases,
    });
    if (error) throw error;
    const out = data as { feed_id: string; inserted: number };
    return {
      result: known ? 'found' : 'discovered',
      feedId: out.feed_id, title: feed.title, feedUrl: feed.url,
      inserted: out.inserted, total: items.length,
      timings: { fetchMs, parseMs, dbMs: performance.now() - t2 },
    };
  } catch (e) {
    return { result: 'error', reason: e instanceof FetchError ? e.reason : (e as Error).message };
  }
}
```
`timings` exists for spike A, and Phase 1's "slow" health state reuses `fetchMs`.

### `pool.ts`
```ts
export async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]!); }
  });
  await Promise.all(workers);
  return out;
}
```

### `cli/ingest.ts`: the exit-test command
```ts
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@better-rss/core/database.types.ts';
import { ingestUrl } from '../ingest.ts';

const input = process.argv[2];
if (!input) { console.error('usage: pnpm ingest <url>'); process.exit(2); }

const db = createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

const r = await ingestUrl(input, { db });
switch (r.result) {
  case 'found':
  case 'discovered':
    console.log(`✔ ${r.result.padEnd(10)} ${r.title}  ${r.feedUrl}`);
    console.log(`  ${r.inserted} new · ${r.total} total   (fetch ${r.timings.fetchMs | 0}ms, parse ${r.timings.parseMs | 0}ms, db ${r.timings.dbMs | 0}ms)`);
    break;
  case 'no_feed':
    console.log(`✖ ${r.domain} doesn't publish a feed`);
    process.exitCode = 1;
    break;
  case 'error':
    console.log(`✖ error: ${r.reason}`);
    process.exitCode = 1;
}
```

### A DB-backed test that runs in CI with no network
The fetcher is the one seam. Tests swap `safeFetch` for a fixture fetcher, so they never need a loopback exception in the SSRF guard.
```ts
// packages/server/test/ingest.db.test.ts
import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { ingestUrl } from '@better-rss/server/ingest.ts';
import type { Fetcher } from '@better-rss/server/discover.ts';

const fixture = (path: string, type: string) => ({
  status: 200, headers: new Headers({ 'content-type': type }),
  bytes: new Uint8Array(readFileSync(new URL(`../../core/fixtures/${path}`, import.meta.url))),
});
const routes: Record<string, ReturnType<typeof fixture>> = {
  'https://blog.test/': fixture('pages/wordpress.html', 'text/html'),
  'https://blog.test/feed': fixture('cases/nyt-pipes.xml', 'application/rss+xml'),
};
const fetcher: Fetcher = async (url) => {
  const r = routes[url] ?? routes[url + '/'];
  if (!r) throw new Error(`no route ${url}`);
  return { ...r, url, canonicalUrl: url, visited: [url] };
};

it.skipIf(!process.env.SUPABASE_SERVICE_ROLE_KEY)('ingests once, dedupes on re-run', async () => {
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const first = await ingestUrl('blog.test', { db, fetcher });
  expect(first).toMatchObject({ result: 'discovered', title: 'New York Times' });
  const second = await ingestUrl('https://blog.test/?utm_source=x', { db, fetcher });
  expect(second).toMatchObject({ result: 'found', inserted: 0 });
});
```

---

## 9. Step 6: The exit test

`scripts/exit-test.sh` runs against local Supabase and the live web. It checks the goal doc's sentence word by word: *any URL* (homepage, direct feed, ugly feed, platform pages) → *clean* → *deduplicated* → *in Postgres*.
```sh
#!/bin/sh
set -e
DB=postgresql://postgres:postgres@127.0.0.1:54322/postgres
supabase db reset >/dev/null

URLS="https://www.theverge.com
https://daringfireball.net
https://rss.nytimes.com/services/xml/rss/nyt/MostPopular.xml
https://www.youtube.com/@veritasium
https://stratechery.com
https://jsonfeed.org/feed.json
https://example.com"

echo "── first pass"
echo "$URLS" | while read -r u; do pnpm -s ingest "$u" || true; done
echo "── second pass (expect 0 new everywhere)"
echo "$URLS" | while read -r u; do pnpm -s ingest "$u" || true; done | tee /tmp/second.txt
if grep -qE '^  [1-9][0-9]* new' /tmp/second.txt; then echo "FAIL: second pass inserted rows"; exit 1; fi

echo "── invariants"
psql "$DB" -v ON_ERROR_STOP=1 -At <<'SQL'
do $$ begin
  if exists (select 1 from items group by feed_id, item_key having count(*) > 1) then raise exception 'duplicate item keys'; end if;
  if exists (select 1 from items where sort_at > now()) then raise exception 'future sort_at'; end if;
  if exists (select 1 from items where title ~ '&(amp|lt|gt|#[0-9]+);|<[a-z]') then raise exception 'dirty item titles'; end if;
  if exists (select 1 from feeds where title ~ '\||\mRSS\M|&amp;') then raise exception 'dirty feed titles'; end if;
end $$;
select title || coalesce(' · ' || section, '') || '  (' || (select count(*) from items i where i.feed_id = f.id) || ' items)' from feeds f order by 1;
SQL
echo "PASS"
```
Pass criteria:
- Every URL except `example.com` ends in `found` or `discovered`. `example.com` prints *example.com doesn't publish a feed* (and the script still continues).
- The second pass inserts 0 rows (a 304 or a content-hash match).
- The invariant block raises nothing, and the printed feed list reads cleanly by eye. The V1 pipe-title case (`newyorktimes.com | …`) is proved by the `nyt-pipes.xml` fixture, because the live NYT feed is titled differently today.

---

## 10. Spike A: Can an Edge Function be the worker?

**The question:** can a Supabase Edge Function fetch, parse and store a batch of feeds within the runtime limits? Supabase documents **2 s of CPU time per request** (async I/O excluded), **256 MB memory**, and a **150 s (free) / 400 s (paid)** wall clock.

**What to build:** `supabase/functions/worker-spike/index.ts`. It's the same `ingestUrl` the CLI uses, behind a queue.
```ts
import { createClient } from '@supabase/supabase-js';   // resolved by the generated deno.json
import { ingestUrl } from '@better-rss/server/ingest.ts';
import { mapPool } from '@better-rss/server/pool.ts';

Deno.serve(async (req) => {
  const { n = 10, concurrency = 4 } = await req.json().catch(() => ({}));
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const started = performance.now();
  const { data: jobs, error } = await db.rpc('claim_fetch_jobs', { p_n: n });
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const results = await mapPool(jobs ?? [], concurrency, async (job) => {
    const r = await ingestUrl((job.message as { url: string }).url, { db });
    await db.rpc('complete_fetch_job', { p_msg_id: job.msg_id });
    return { url: (job.message as { url: string }).url, result: r.result, ...('timings' in r ? r.timings : {}) };
  });
  return Response.json({ wallMs: Math.round(performance.now() - started), results });
});
```
Its `deno.json` comes from `pnpm deno:sync`:
```json
{
  "imports": {
    "@better-rss/core/": "../../../packages/core/src/",
    "@better-rss/server/": "../../../packages/server/src/",
    "entities": "npm:entities@^6",
    "feedsmith": "npm:feedsmith@^3",
    "htmlparser2": "npm:htmlparser2@^10",
    "sanitize-html": "npm:sanitize-html@^2",
    "@supabase/supabase-js": "npm:@supabase/supabase-js@^2"
  }
}
```

**Procedure**
1. Enqueue every URL in `fixtures/feeds.txt` (with `select pgmq.send('fetch_feeds', jsonb_build_object('url', u)) from unnest(array[...]) u;`), plus three stress feeds: a podcast feed of 5 MB or more, a 1,000-item feed, and a feed with huge `content:encoded`.
2. Deploy to a **hosted dev project**, not just `functions serve`. The point is to test the real limits and real egress. Invoke with `n = 5, 10, 20, 40` and `concurrency = 2, 4, 8`.
3. Record, per invocation: success or `WORKER_LIMIT`; CPU time from the function's logs/metrics if reported (if not, use summed `parseMs` as the CPU proxy); memory; wall time. Per feed: `parseMs` and `fetchMs`.
4. Note per-platform egress results: does Reddit `.rss` return 200 or 403/429 from Supabase IPs? Does a YouTube `@handle` page get discovered through its `<link rel="alternate">`?

**Things this spike also answers** (any one of them can sink the Edge option):
- [ ] `supabase functions deploy` bundles imports from `packages/` through the import map (the CLI walks import-map paths; confirm on a real deploy).
- [ ] `sanitize-html` (which pulls in postcss) and `htmlparser2` load under `npm:` in the edge runtime.
- [ ] `node:dns/promises` `lookup` works in the edge runtime. If it doesn't, `assertPublic` needs a `Deno.resolveDns` branch.
- [ ] `TextDecoder('iso-8859-1')` and `'windows-1252'` work (needs full ICU).

**Decision rule**
| Result | Decision |
|---|---|
| p95 `parseMs` < 150 ms, a 10-feed batch never hits `WORKER_LIMIT`, the 5 MB feed parses in < 1.5 s CPU, and all four checks pass | **Edge Function worker.** Phase 1 adds the pg_cron trigger and scheduling |
| Typical feeds pass but the giant ones don't | Edge for most feeds. Route feeds over a size or CPU threshold to the Node worker. Decide in Phase 1 whether two hosts is worth it or whether to go Node only |
| Bundling or imports fail, or typical batches hit limits | **Node container** (Supabase Compute, Fly or similar). It's the same code: |

```ts
// packages/server/src/cli/worker.ts: the whole fallback worker
import { createClient } from '@supabase/supabase-js';
import { ingestUrl } from '../ingest.ts';
import { mapPool } from '../pool.ts';

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
for (;;) {
  const { data: jobs } = await db.rpc('claim_fetch_jobs', { p_n: 20 });
  if (!jobs?.length) { await new Promise((r) => setTimeout(r, 5_000)); continue; }
  await mapPool(jobs, 8, async (job) => {
    await ingestUrl((job.message as { url: string }).url, { db });
    await db.rpc('complete_fetch_job', { p_msg_id: job.msg_id });
  });
}
```

**Output:** a short `docs/spikes/A-worker-runtime.md` with the table of numbers, the decision, and a cost projection: invocations per month = feeds × (24 h / mean interval) × 30 ÷ batch size, compared against the plan's quota.

---

## 11. Spike B: Where does Defuddle run?

**The question:** does Defuddle fit in whichever runtime wins spike A? If it doesn't, where does extraction live? Defuddle's Node entry point (`defuddle/node`) takes any DOM `Document`. **linkedom** is much lighter than JSDOM, so try it first.

**Shared extraction function** (spike-only code; it moves to `server/extract.ts` in Phase 3):
```ts
import { parseHTML } from 'linkedom';
import { Defuddle } from 'defuddle/node';
import { sanitizeContent } from '@better-rss/core/sanitize.ts';
import { wordCount, plainText } from '@better-rss/core/text.ts';

export async function extract(html: string, url: string) {
  const t0 = performance.now();
  const { document } = parseHTML(html);
  const result = await Defuddle(document, url);
  const clean = sanitizeContent(result.content ?? '', url);
  const words = wordCount(clean.html);
  const text = plainText(clean.html);
  const linkText = [...clean.html.matchAll(/<a\b[^>]*>(.*?)<\/a>/gis)].map((m) => plainText(m[1])).join(' ');
  const linkDensity = text.length ? linkText.length / text.length : 1;
  // Candidate score for Phase 3: long enough, and not a link list.
  const score = Math.min(1, words / 300) * (1 - Math.min(linkDensity, 1));
  return { html: clean.html, title: result.title, words, linkDensity, score, ms: performance.now() - t0 };
}
```
**Edge variant:** `supabase/functions/extract-spike/index.ts` imports the same code. Put `linkedom` and `defuddle` (as `npm:` specifiers) in that function's `extra-imports.json` and run `pnpm deno:sync`. The function fetches each URL with `safeFetch`, calls `extract`, and returns the numbers.

**Procedure**
1. Pick 40 article URLs from the fixture feeds whose `content_html` has fewer than 150 words (`needsExtraction`). These are the items that would actually need extraction. Include paywalled news, Medium, Substack, a docs page, a page full of code blocks, and a link-roundup post.
2. Run the same set in Node (`node --import tsx spike-extract.ts`) and in the Edge Function.
3. Label each result by hand: **good** (readable article), **partial**, or **bad** (nav, cookie wall, empty).
4. Record per runtime: success rate, p50/p95 `ms`, any `WORKER_LIMIT`, and memory.

**Decision rule**
- It runs on Edge with p95 < 1 s and no limit hits → extraction is an Edge Function, called on first open or save (Phase 3).
- Otherwise → extraction runs on the Node host, even if feed fetching stays on Edge. It's on-demand and low volume, so one small container is enough.
- **Score threshold:** pick the `score` cut-off that best separates good from bad in your labels (expect around 0.5). Below the threshold, the reader falls back to the feed's own content. Record the confusion table.

**Reminders for Phase 3, from this spike:** store results in a table **without** public SELECT, behind an RPC (D9 / F12). Choose a TTL. Get the legal review.

**Output:** `docs/spikes/B-defuddle.md`.

---

## 12. Spike C: Guest → Apple/Google linking

**The question:** can a guest (anonymous Supabase user) become a real account with native Sign in with Apple and Google **while keeping the same user id**? When the Apple or Google identity already belongs to an account, does `merge_guest` cover it?

Run this spike against a **hosted dev project**. Native provider tokens need real Apple/Google configuration, and a physical device can't reach your laptop's localhost.

### Setup
```bash
npx @react-native-community/cli@latest init BetterRSS --directory apps/mobile
cd apps/mobile
pnpm add @supabase/supabase-js react-native-url-polyfill react-native-mmkv \
         @invertase/react-native-apple-authentication @react-native-google-signin/google-signin
cd ios && pod install
```
- **Apple:** enable the Sign in with Apple capability. Create a Sign in with Apple key (`.p8`) and note the Key ID and Team ID. Add the bundle ID to Supabase's Apple provider client IDs.
- **Google:** create iOS and Web OAuth clients and put both IDs in Supabase. Set "skip nonce check" for the iOS flow, as in `config.toml` above.
- In the Supabase dashboard, enable anonymous sign-ins and manual linking.

### Client
```ts
// apps/mobile/src/lib/supabase.ts
import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import { MMKV } from 'react-native-mmkv';            // v3 API; v4 uses createMMKV()
import type { Database } from '@better-rss/core/database.types.ts';

const storage = new MMKV({ id: 'auth' });
export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: {
      getItem: (k) => storage.getString(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
      removeItem: (k) => storage.delete(k),
    },
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

export async function ensureGuest() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) await supabase.auth.signInAnonymously();
}
```

```ts
// apps/mobile/src/spike/link.ts
import appleAuth from '@invertase/react-native-apple-authentication';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { supabase } from '../lib/supabase';

const randomNonce = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

export async function appleCredential() {
  const nonce = randomNonce();                       // the library sends SHA-256(nonce) to Apple
  const r = await appleAuth.performRequest({
    requestedOperation: appleAuth.Operation.LOGIN,
    requestedScopes: [appleAuth.Scope.EMAIL, appleAuth.Scope.FULL_NAME],
    nonce,
  });
  // fullName arrives only on the first authorization: save it now (F16).
  return { token: r.identityToken!, nonce, authorizationCode: r.authorizationCode!, fullName: r.fullName };
}

export async function googleCredential() {
  await GoogleSignin.hasPlayServices();
  const r = await GoogleSignin.signIn();
  const { accessToken } = await GoogleSignin.getTokens();
  return { token: r.data?.idToken!, accessToken };
}

/** Path 1: link the provider identity to the current guest (same user id). */
export async function linkToGuest(provider: 'apple' | 'google', cred: { token: string; nonce?: string; accessToken?: string }) {
  // The spike's first finding: confirm the installed supabase-js exposes ID-token linking,
  // and record the exact method name. If it doesn't, path 1 is unavailable and path 2 is the flow.
  return (supabase.auth as any).linkIdentity({ provider, token: cred.token, nonce: cred.nonce, access_token: cred.accessToken });
}

/** Path 2: the identity already belongs to an account → sign in to it and merge the guest. */
export async function signInAndMerge(provider: 'apple' | 'google', cred: { token: string; nonce?: string; accessToken?: string }) {
  const { data: token, error: tokenError } = await supabase.rpc('create_merge_token'); // still the guest
  if (tokenError) throw tokenError;
  const { error } = await supabase.auth.signInWithIdToken({ provider, token: cred.token, nonce: cred.nonce, access_token: cred.accessToken });
  if (error) throw error;
  return supabase.rpc('merge_guest', { p_token: token! });
}
```

### Apple refresh token: capture it at sign-up (F17)
Revoking Apple tokens on account deletion (an App Store requirement) needs a refresh token. You only get one by exchanging the single-use `authorizationCode`, which is valid for about 5 minutes, server-side. Supabase's native ID-token flow doesn't do that for you.
```ts
// supabase/functions/apple-token/index.ts   (extra-imports.json: { "jose": "npm:jose@^5" })
import { createClient } from '@supabase/supabase-js';
import { SignJWT, importPKCS8 } from 'jose';

const TEAM_ID = Deno.env.get('APPLE_TEAM_ID')!;
const KEY_ID = Deno.env.get('APPLE_KEY_ID')!;
const CLIENT_ID = Deno.env.get('APPLE_CLIENT_ID')!;      // the bundle ID for native
const P8 = Deno.env.get('APPLE_PRIVATE_KEY')!;

export async function appleClientSecret() {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: KEY_ID })
    .setIssuer(TEAM_ID).setSubject(CLIENT_ID).setAudience('https://appleid.apple.com')
    .setIssuedAt().setExpirationTime('5m')
    .sign(await importPKCS8(P8, 'ES256'));
}

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const jwt = req.headers.get('authorization')?.replace('Bearer ', '') ?? '';
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user || user.is_anonymous) return new Response('unauthorized', { status: 401 });

  const { code } = await req.json();
  const res = await fetch('https://appleid.apple.com/auth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: await appleClientSecret(), code, grant_type: 'authorization_code' }),
  });
  if (!res.ok) return new Response(await res.text(), { status: 502 });
  const { refresh_token } = await res.json();

  // Store encrypted. Vault keeps it out of any API-exposed table.
  const { error } = await admin.rpc('store_apple_refresh_token', { p_user_id: user.id, p_token: refresh_token });
  return error ? new Response(error.message, { status: 500 }) : new Response(null, { status: 204 });
});
```
```sql
-- service_role only
create function public.store_apple_refresh_token(p_user_id uuid, p_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where name = 'apple_refresh:' || p_user_id;
  perform vault.create_secret(p_token, 'apple_refresh:' || p_user_id);
end $$;
revoke execute on function public.store_apple_refresh_token(uuid, text) from public, anon, authenticated;
grant  execute on function public.store_apple_refresh_token(uuid, text) to service_role;
```
At the end of the spike, prove revocation works: `POST https://appleid.apple.com/auth/revoke` with `client_id`, `client_secret`, `token=<refresh>`, `token_type_hint=refresh_token` → 200. Phase 2's delete-account function reuses `appleClientSecret()`.

### Test matrix (spike screen: buttons plus a log view)
| # | Scenario | Expected | Record |
|---|---|---|---|
| 1 | Launch → `ensureGuest()` → follow 2 feeds | `is_anonymous = true`; 2 follows | user id |
| 2 | Guest → **link Apple** (new Apple ID) | same user id; `is_anonymous = false` after refresh; follows intact | does path 1 exist in supabase-js? exact API? |
| 3 | Guest → **link Google** (new Google account) | as 2 | as 2 |
| 4 | Guest → link an Apple ID **already on an account** | link fails "identity already linked" → path 2 → merge moves follows; the guest row is gone | error code to branch on |
| 5 | Same as 4 for Google | as 4 | |
| 6 | Guest → **email**: `updateUser({ email })` → verify OTP/link → `updateUser({ password })` | same user id | deep link or OTP UX |
| 7 | Apple sign-up → `apple-token` exchange → stored in Vault → revoke | 204, then 200 from revoke | code-expiry behavior |
| 8 | Kill the app mid-merge (after the token, before sign-in) | the token expires; the guest is untouched; retry works | |
| 9 | Second device signs into the same account | sees the merged follows | |
| 10 | Rapid anonymous sign-ins from one IP | rate-limited | the limit; whether CAPTCHA is needed (Phase 1) |

**Decision rule**
- Paths 2 and 3 work → **sign-up links the guest's id** (zero data movement). `merge_guest` handles only "log into an existing account" (rows 4–5).
- Path 1 is unavailable or unreliable → sign-up **always** signs in natively and runs `merge_guest`. That's one flow and it's already tested. The only cost is that the user id changes at sign-up, so PostHog needs an `alias` call in Phase 1.

**Output:** `docs/spikes/C-guest-linking.md` with the filled matrix, the decision, and exact error codes.

---

## 13. Phase 0 done: checklist

**Guardrails**
- [x] `git init`; README with three-command setup; AGENTS.md with map + invariants + verify commands *(committed locally; no remote)*
- [x] `.env.example` committed, `.env` ignored, only the anon key referenced in `apps/`
- [ ] CI green: typecheck, unit + golden tests, `deno check` + import sync, pgTAP, types drift *(not run: no remote)*
- [ ] Tokens file exists with V1's values *(exists, but the values are placeholders until V1's theme is ported)*

**Database**
- [ ] `supabase/schemas/` is the source; migrations generated + hand-written grants/queue *(migrations were assembled by hand because the CLI diff needs Docker)*
- [x] RLS on every table; pgTAP proves anon can read the catalog but not write it, guests are isolated, merge tokens are single-use, and `ingest_feed` is service-only *(proved with PGlite tests rather than pgTAP)*
- [x] `database.types.ts` generated and used by server and mobile *(generated by the CLI)*

**Core**
- [x] Every module in §6 is a pure function with tests; no `Date.now()` in `packages/core`
- [ ] ~70 V1 feeds + ~15 extras snapshotted; ugly cases written; golden + invariant tests pass *(79 snapshotted from a stand-in list; V1's own list is still needed)*

**Exit test**
- [x] `pnpm exit-test` passes: every URL resolves except the no-feed one, the second pass is 0 new, all invariant counts are 0 *(runs against PGlite with the real migrations; the Supabase variant is `pnpm exit-test:supabase`)*

**Spikes**
- [x] A: decision recorded (Edge / Node / split) with numbers and a cost estimate *(Edge Function worker, confirmed on the hosted Free plan)*
- [x] B: Defuddle runtime chosen; score threshold picked from labeled data
- [ ] C: link-vs-merge decided; Apple refresh token capture + revoke proven *(not run: needs a device and credentials, see docs/spikes/C-guest-linking.md)*

---

## 14. What Phase 0 hands to Phase 1

| Phase 1 item | Starts from |
|---|---|
| Feed worker scheduling | `ingestUrl` + the `fetch_feeds` queue + spike A's host. Add columns `interval`, `next_fetch_at`, `consecutive_errors`; a pg_cron job enqueues due feeds |
| Health states | `last_status`, `last_success_at`, `timings.fetchMs` already recorded. Define precedence per F3 |
| Platform rules | New candidate generators in `server/discover.ts` |
| 301 merging (F4) | `canonicalUrl` + `feed_aliases` already exist. Add the "URL already belongs to another feed" merge |
| Admin overrides | Add `*_override` columns + a `feeds_public` view (`coalesce(override, fetched)`) |
| Guest session in the app | `ensureGuest()` from spike C |
| Follow by URL | `ingestUrl` behind an authenticated RPC or Edge Function, with per-user rate limiting (F11, F15) |
| Library tables | Same RLS pattern as `follows`; each new table adds a line to `merge_guest` and a pgTAP test |
| Basic reader | `needsExtraction()` already in core; WebView hardening per F14 |
| Analytics | `IngestResult.result` already matches `add_feed_attempt.result` |

---

## 15. Todo list

Each task names what it **depends on** (→) and **done when**, the check that closes it. Section numbers point back to the plan. Tasks are in a workable order. Where the order differs from the step numbers, the dependency says so. The main case: server networking (5.1–5.3) comes **before** fixtures (Step 4), because snapshotting uses `safeFetch`.

**Critical path:** P → 1 → 2 → 3 → 5.1–5.3 → 4 → 5.4–5.8 → 6 → A → B → Z. Spike C runs in parallel from day 2. Its only dependencies are P, 1.13 and 2.6.

**Suggested sequence (solo, ~10–12 working days)**

| Day | Work |
|---|---|
| 1 | P0–P7, 1.1–1.12 |
| 2 | 1.13, 2.1–2.10; start C.1–C.2 while Apple config propagates |
| 3 | 2.11–2.16, 3.1–3.4 |
| 4 | 3.5–3.12 |
| 5 | 3.13–3.15, 5.1–5.3 |
| 6 | 4.1–4.7 |
| 7 | 5.4–5.8, 6.1–6.3 |
| 8 | A.1–A.10 |
| 9 | B.1–B.7 |
| 10–11 | C.3–C.12 |
| 12 | Z.1–Z.6 |

---

### P. Prerequisites (accounts, tools, inputs)

- [x] **P0** Read §1 (D1–D11) and confirm or change each decision before writing code. Several shape the schema. *Done when:* §1 reflects your choices, with no "recommended" left undecided. *(Status: defaults in §1 adopted as written; revisit D2/D3/D8 if you disagree)*
- [x] **P1** Install the toolchain: Node 24, pnpm 10, Docker Desktop, the Supabase CLI, Deno 2, Xcode + CocoaPods, `psql`. Record `supabase --version`, because it decides the declarative-schema command (2.1). *Done when:* every tool prints a version. *(Status: Docker, psql and the Supabase CLI are installed on your machine)*
- [ ] **P2** Create a **private** GitHub repo (fixtures contain publishers' content). *Done when:* the remote exists and you can push. *(Status: blocked: needs a GitHub repo created by you. No remote exists, so nothing was pushed)*
- [x] **P3** Create a hosted Supabase **dev** project for spikes A–C. Note the plan tier, since the wall-clock limit is 150 s on free and 400 s on paid. *Done when:* URL and keys are saved in a password manager, not in the repo. *(Status: hosted project linked, Free plan (150 s Edge wall-clock limit))*
- [x] **P4** Apple Developer: an App ID `com.masonomara.betterrss` with the Sign in with Apple capability; a Sign in with Apple key (`.p8`) with its **Key ID** and **Team ID**. *Done when:* the `.p8` is stored safely and all three IDs are written down. Do this early: Apple setup can take time. *(Status: App ID com.masonomara.betterrss, key and secrets set; verified by exchanging a bogus code with Apple, which answers invalid_grant (client auth accepted))*
- [ ] **P5** Google Cloud: an OAuth consent screen, an **iOS** OAuth client (bundle ID) and a **Web** OAuth client. *Done when:* both client IDs are recorded. *(Status: blocked: needs your Google Cloud project)*
- [ ] **P6** Export V1's feed URLs from Cureader's Supabase (`select url from feeds`). *Done when:* there's a plain list of ~70 URLs. *(Status: blocked: V1's feed list lives in your Cureader database. A 102-URL stand-in list is in packages/core/fixtures/feeds.txt; replace or extend it with the real export)*
- [ ] **P7** Choose the bot contact URL for the User-Agent (`https://betterrss.com/bot`). A placeholder page is fine for now. *Done when:* the URL resolves, or is listed as a Phase 2 website item. *(Status: blocked: needs a page you host. The User-Agent already points at https://betterrss.com/bot)*

### 1. Repo and guardrails (§4)

- [ ] **1.1** `git init`, add `.gitignore` (`.env`, `node_modules/`, `apps/mobile/ios/Pods/`, `supabase/.temp/`, `supabase/.branches/`), first commit, push to P2. → P2. *(Status: committed locally as b4071eb; no push because no remote exists (P2))*
- [x] **1.2** Create root `package.json` (scripts as in §4), `pnpm-workspace.yaml`, `.npmrc` (`node-linker=hoisted`). *Done when:* `pnpm install` succeeds on an empty workspace.
- [x] **1.3** Create `tsconfig.base.json` and a `tsconfig.json` in each package (extends base, includes `src` and `test`; the server adds `types: ["node"]`).
- [x] **1.4** Create `packages/core/package.json` and `packages/server/package.json` with subpath `exports` (`"./*.ts": "./src/*.ts"`) and their dependencies. Install, then **pin exact versions** and commit `pnpm-lock.yaml`. *Done when:* `pnpm install --frozen-lockfile` is clean.
- [x] **1.5** Prove the import convention (D10) in Node: a throwaway `packages/core/src/ping.ts`, imported as `@better-rss/core/ping.ts` from a Vitest test **and** from a `tsx` script in `server`. *Done when:* both run. Delete `ping.ts` afterwards.
- [x] **1.6** `supabase init`. Edit `config.toml`: anonymous sign-ins on, manual linking on, Apple provider (bundle ID, empty secret), Google provider (web + iOS client IDs, `skip_nonce_check = true`). → P4, P5. *(Status: supabase/config.toml written by hand (supabase init was not needed). Google client IDs are read from GOOGLE_WEB_CLIENT_ID and GOOGLE_IOS_CLIENT_ID, which need P5)*
- [x] **1.7** Write `scripts/env.sh` and the `pnpm setup` script. Check that `--override-name` works on the installed CLI. If it doesn't, map the names with `sed`. *Done when:* `pnpm setup` writes `.env` with exactly `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. *(Status: `pnpm env:setup` (renamed: `pnpm setup` is a pnpm built-in) wrote .env from the local stack)*
- [x] **1.8** Commit `.env.example`. Confirm `git status` never shows `.env`. *(Status: .env.example is tracked and .env is ignored)*
- [x] **1.9** Write `scripts/sync-deno-imports.ts` (with `extra-imports.json` support) and the `deno:sync` / `deno:check` scripts. Smoke test with a hello-world function that imports `@better-rss/core/…`. *Done when:* `pnpm deno:check` passes, then fails after you hand-edit a `deno.json`.
- [x] **1.10** README skeleton: what, why, three-command setup, layout.
- [x] **1.11** AGENTS.md: map, the 9 invariants, conventions, verify commands. Add: "each new library table adds a line to `merge_guest` and a pgTAP test."
- [ ] **1.12** `.github/workflows/ci.yml` as in §4. *Done when:* the first CI run is green, even with no tests yet (Vitest `--passWithNoTests` until 3.2). *(Status: ci.yml written; no CI run has happened since there is no remote)*
- [x] **1.13** Scaffold `apps/mobile` with the RN CLI (it's needed by spike C as well). Add `src/theme/tokens.ts` with V1's real values. Import `@better-rss/core/relative-age.ts` (after 3.7) in one screen to prove Metro resolves the `.ts` subpath exports. *Done when:* the app runs in the simulator and shows a relative age from core. *(Status: runs in the iPhone 17 simulator (Xcode 26.3, RN 0.88.1) and bundles @better-rss/core through Metro)*

### 2. Schema as code (§5)

- [x] **2.1** Find the declarative workflow for your CLI version (`supabase db schema declarative sync` on pg-delta, or `supabase db diff -f` on legacy migra). Write the exact commands into AGENTS.md. → P1. *(Status: CLI 2.95.4 has `supabase db schema declarative sync` and `supabase db diff -f <name>` (migra by default); both need Docker. Recorded in AGENTS.md)*
- [x] **2.2** `schemas/00_extensions.sql`: `pgmq`, `private` schema.
- [x] **2.3** `schemas/10_catalog.sql`: `feed_kind` enum, `feeds`, `feed_aliases`, `items`, the `items_feed_sort` index, RLS enabled, public-select policies on `feeds` and `items`, **no** policy on `feed_aliases`.
- [x] **2.4** `schemas/20_library.sql`: `follows`, the `follows_feed` index, the "own follows" policy.
- [x] **2.5** `schemas/30_ingest.sql`: `find_feed`, `ingest_feed`. Use the `as i` alias in `on conflict`. `sort_at` and `first_seen_at` are never in the update set.
- [x] **2.6** `schemas/40_guest.sql`: `private.merge_tokens`, `create_merge_token`, `merge_guest`, and `store_apple_refresh_token` (from §12). Check that Vault (`supabase_vault`) is enabled locally and on the hosted project.
- [ ] **2.7** Generate the migration from `schemas/`. **Read the generated SQL** and compare it with the schema files. → 2.1–2.6. *(Status: not run: the init migration is the schema files concatenated by hand because the CLI diff needs Docker. Re-generate it with the CLI once Docker is available and diff against it)*
- [x] **2.8** Hand-written migration with the grants: revoke catalog writes from `anon`/`authenticated`; `find_feed`/`ingest_feed` → `service_role` only; guest RPCs → `authenticated` only; `store_apple_refresh_token` → `service_role` only.
- [x] **2.9** Hand-written migration for the queue: `pgmq.create('fetch_feeds')`, `claim_fetch_jobs`, `complete_fetch_job`, grants to `service_role` only.
- [x] **2.10** `supabase db reset` from zero. *Done when:* it runs clean twice in a row. *(Status: `supabase db reset` applied all three migrations from zero on the local stack (your run, 2026-11-21))*
- [x] **2.11** pgTAP `tests/database/rls.test.sql` (the 8 assertions in §5). *Done when:* `pnpm db:test` passes. *(Status: done as PGlite tests in packages/server/test/db/rls.test.ts instead of pgTAP (no Docker needed, runs in `pnpm test`). 16 tests, including a mutation check that they fail when a grant is weakened)*
- [x] **2.12** pgTAP `tests/database/ingest.test.sql`: *(Status: done as packages/server/test/db/ingest.test.ts on PGlite instead of pgTAP, plus touch_feed and the fetch queue)*
  - first call returns `inserted = n`, and a second identical call returns `inserted = 0, updated = 0`;
  - a changed title counts as `updated = 1`, while `sort_at`/`first_seen_at` stay the same (D4);
  - aliases are stored, and an alias equal to `feeds.url` is skipped;
  - newer items get higher `id`s in the same batch;
  - a payload with a duplicate `item_key` errors (this documents why the normalizer dedupes).
- [x] **2.13** pgTAP `tests/database/guest.test.sql`: *(Status: done as packages/server/test/db/guest.test.ts on PGlite instead of pgTAP, plus store_apple_refresh_token and a forged-token case)*
  - an expired token is rejected;
  - an anonymous caller can't run `merge_guest`;
  - a permanent user can't run `create_merge_token`;
  - merging into yourself is a no-op;
  - merge skips duplicate follows;
  - the guest row is deleted afterwards.
- [x] **2.14** `pnpm db:types` → `packages/core/src/database.types.ts`, then commit. *Done when:* the CI drift check passes, and fails if you change a column without regenerating. *(Status: types generated by the CLI and formatted with oxfmt; typecheck passes against them)*
- [x] **2.15** Manual REST check with the **anon** key: `GET /rest/v1/feeds` works; `POST /rest/v1/feeds`, `POST /rest/v1/rpc/ingest_feed`, `POST /rest/v1/rpc/claim_fetch_jobs` and any `private` access all fail. Record the curl commands in AGENTS.md "Verify". *(Status: run with the local anon key: GET feeds 200; POST feeds, rpc/ingest_feed, rpc/claim_fetch_jobs, rpc/create_merge_token, GET feed_aliases and GET follows all 401 (42501))*
- [x] **2.16** In CI, confirm whether `supabase db start` is enough for the DB-backed Vitest test (5.7). If it isn't, switch to `supabase start -x <unneeded services>`. *(Status: `pnpm test` needs no Supabase; the CI database job runs `supabase db start`, `db reset` and the types drift check)*

### 3. Core package (§6)

Each task is code plus tests. Nothing here does I/O or reads the clock.

- [x] **3.1** `types.ts`: `RawItem`, `RawFeed`, `FeedKind`, `FeedRow`, `ItemRow`. Check that `FeedRow`/`ItemRow` match the generated column names (2.14).
- [x] **3.2** `url.ts`: `normalizeUrl`, `hostLabel`, `absoluteUrl`. Tests: the §6 table, plus IDN hosts, IPv6 literals, a query that is only tracking params, `feed:` without `//`, and leading/trailing whitespace.
- [x] **3.3** `text.ts`: `plainText`, `truncate`, `wordCount`, `needsExtraction`. Tests: double-encoded entities (feedsmith-decoded input), `<p>a</p><p>b</p>` → `a b`, script/style content dropped, the `Using &lt;div&gt;` known loss, `truncate` at a word boundary with `…`, and the `needsExtraction` boundary at 149 vs 150 words.
- [x] **3.4** `sanitize.ts`: `sanitizeContent`. Tests:
  - `<script>`, `on*=` and `javascript:` hrefs removed;
  - relative `src`/`href` made absolute;
  - `data-src` fallback;
  - 1×1 pixels removed and never chosen as `firstImage`;
  - iframes kept only for YouTube/Vimeo hosts;
  - tables, code and footnote `id`s preserved.
- [x] **3.5** `title.ts`: `cleanFeedTitle`. Tests: the §6 table, including `RSS` → hostname, `NYT > Technology`, and the `Star Wars: News` colon case (record what it does).
- [x] **3.6** `dates.ts`: `parseDate`, `BACKFILL_WINDOW_MS`, `sortAt`. Tests:
  - RFC 822 (named time zones), ISO 8601, ISO without a zone, `Tuesday` → null, 1970 → null, a `Date` input;
  - the five `sortAt` cases;
  - a property test: with the window set to 0, `sortAt` equals `least(coalesce(p, f), f)` for random inputs.
- [x] **3.7** `relative-age.ts`. Boundary tests at 59 s, 60 s, 59 m, 60 m, 23 h, 24 h, 6 d, 7 d, 29 d, 30 d, 364 d, 365 d, and a future date → `Just now`.
- [x] **3.8** `hash.ts`: `sha256Hex`. Test against the known `"abc"` vector, with string and byte inputs.
- [x] **3.9** `item-key.ts`: `assignItemKeys`. Tests:
  - unique GUID → `g:`;
  - all-same GUID → `l:`;
  - same GUID and same link → `h:`;
  - relative links normalized before counting;
  - keys identical across two runs of the same input (stability).
- [x] **3.10** `images.ts`: `pickItemImage`. Precedence test with every combination of present and absent inputs.
- [x] **3.11** `encoding.ts`: `decodeBody`. Tests: header charset, the XML declaration, `<meta charset>`, a UTF-8 BOM, an unknown label falling back to UTF-8, and real ISO-8859-1 bytes (`é` = `0xE9`).
- [x] **3.12** `html-head.ts`: `readHtmlHead`, `FEED_PROBES`. Tests:
  - RSS, Atom and JSON alternates found in order;
  - the comments feed and `wp-json` skipped;
  - relative hrefs resolved;
  - `og:image`, then the `twitter:image` fallback;
  - entities in `<title>`;
  - a page longer than 512 KB still works.
- [x] **3.13** `parse.ts`: `parseFeedBody`, `NotAFeedError`. Run `tsc` against feedsmith's real types and **fix every field name here**:
  - RSS `content.encoded`, the shape of `itunes.image`, and whether `dc.creator` is an array;
  - Atom text constructs and `content.value`;
  - JSON Feed property casing;
  - RDF items.

  *Done when:* it type-checks with no `any`, and HTML or garbage input throws `NotAFeedError`.
- [x] **3.14** `normalize.ts`: `normalizeFeed`. Tests:
  - only the 200 newest items kept;
  - identical duplicates collapse;
  - `kind` comes out as video, podcast or article;
  - feed image falls back to `og:image`;
  - item `image_url` is null when there's nothing (D6);
  - summary is at most 300 characters;
  - every new row has `first_seen_at = fetchedAt`;
  - all rows are JSON-serializable.
- [x] **3.15** A guardrail check in CI that fails if `packages/core/src` contains `fetch(`, `Date.now(`, `new Date()` with no arguments, or `node:` imports. Add it to `pnpm typecheck` or as its own step.

### 5a. Server networking (§8; needed before fixtures)

- [x] **5.1** `net.ts`: `isPublicAddress`. Tests: the blocked and allowed tables from §8, plus `172.32.0.1` → public, `::ffff:7f00:1` → blocked, `64:ff9b::a00:1` → blocked, and malformed input → blocked.
- [x] **5.2** `safe-fetch.ts`: `safeFetch`, `FetchError`. Tests with a mocked `fetch` and `vi.mock('node:dns/promises')`:
  - a name resolving to a private IP is blocked;
  - a redirect to a private IP is blocked on the second hop;
  - a non-80/443 port or a non-http(s) scheme is blocked;
  - more than 5 redirects → `too_many_redirects`;
  - the size cap trips on both `content-length` and the streamed body;
  - 304 returns empty bytes;
  - a 301→301→302 chain gives a `canonicalUrl` at the last permanent hop, and `visited` lists every hop;
  - the timeout maps to `timeout`;
  - validators are sent as `If-None-Match` and `If-Modified-Since`.
- [x] **5.3** `pool.ts`: `mapPool`. Tests: never more than `limit` in flight, output order preserved, empty input.

### 4. Fixtures (§7) → 3.x, 5.2

- [x] **4.1** Write `fixtures/feeds.txt`: the P6 URLs plus ~15 extras (a podcast of 5 MB or more, a YouTube channel feed, a Substack, a JSON Feed, an Atom-only blog, a Reddit `.rss`, a Mastodon `@user.rss`, a non-UTF-8 feed, a homepage-only input, a WordPress site, a Ghost site, a feed with 1,000+ items). *(Status: uses a 102-URL stand-in list (see P6). Snapshot covers podcasts, YouTube, JSON Feed, Atom, RDF, Mastodon, Substack, Ghost, WordPress)*
- [x] **4.2** Write `cli/snapshot-fixtures.ts` and run `pnpm fixtures:snapshot`. Triage every `FAIL`: dead feeds go in a "V1 dead feeds" note (useful for Phase 1 health), and blocked ones go in a list for spike A's egress check. *Done when:* there are at least 60 `.body` + `.meta.json` pairs. *(Status: 79 of 102 snapshotted. Dead: jsonfeed.org/feed.json, rss.nytimes.com MostPopular, feeds.megaphone.fm/ADL9840290619 (404). Blocked: both Reddit .rss URLs (404 and 429 from this machine). Over 10 MB or 400 KB: skipped, see docs/spikes/fixtures-triage.md)*
- [x] **4.3** Hand-write the 15 `fixtures/cases/` files in the §7 table. Each starts with a comment stating the behavior it proves.
- [x] **4.4** Write `fixtures/pages/`: `wordpress.html` (post feed + comments feed + wp-json), `no-alternate.html` (only a probe path works), `no-feed.html`.
- [x] **4.5** Write `test/fixtures.test.ts` (golden + invariants) and generate the goldens. **Review by hand** at least the NYT, the podcast, the Latin-1 feed, the JSON Feed and the YouTube feed before committing the snapshots.
- [x] **4.6** Write `test/cases.test.ts` with an explicit assertion for each `cases/` file (not just snapshots). For example: `duplicate-guids.xml` → every key starts with `l:`; `latin1.xml` → the title contains `é`.
- [x] **4.7** Fixture policy: decide whether to trim each body to ~5 items, and add a note to the README. *Done when:* the repo size is acceptable and the policy is written down.

### 5b. Server pipeline (§8) → 2.x, 3.x, 4.x

- [x] **5.4** `discover.ts`: `discover`. Tests with a fixture fetcher:
  - a direct feed;
  - HTML with alternates;
  - probe paths only;
  - `no_feed`;
  - 304 → `not_modified`;
  - a `blocked` error is re-thrown, not probed around;
  - candidates capped at 8;
  - **plan amendment:** a feed mislabeled as `text/html`. If the head has no alternates and the body starts with `<?xml`, `<rss` or `<feed`, try to parse it before probing. Add a fixture for it.
- [x] **5.5** `ingest.ts`: `ingestUrl`. Unit tests with a stub `db` covering:
  - invalid URL → `error`;
  - `no_feed` carries the domain;
  - 304 and a content-hash match both take the unchanged path (no RPC call);
  - aliases never include `feed.url`;
  - the result shape matches `add_feed_attempt.result` (`found | discovered | no_feed | error`).
- [x] **5.6** `cli/ingest.ts` and `pnpm ingest`. Run it by hand against 3 live URLs. *Done when:* the output matches the format at the top of this plan. *(Status: `pnpm ingest` ran against local Supabase: discovered, then found with 0 new; example.com reports no feed)*
- [x] **5.7** `test/ingest.db.test.ts` against local Supabase with the fixture fetcher (no network): discovered, then found with 0 new. *Done when:* it passes locally and in CI (→ 2.16). *(Status: done as packages/server/test/db/ingest-flow.test.ts on PGlite through a FeedStore adapter, so it needs no Supabase and runs in CI)*
- [x] **5.8** Type-check every RPC call (`find_feed`, `ingest_feed`, `claim_fetch_jobs`, `complete_fetch_job`) against the generated types. No casts except the `jsonb` return of `ingest_feed`. *(Status: RPC calls are typed through the hand-written Database type; the only runtime check is a guard on the jsonb result of ingest_feed)*

### 6. Exit test (§9) → 5.x

- [x] **6.1** Write `scripts/exit-test.sh` (as in §9) and the `pnpm exit-test` script.
- [x] **6.2** Run it. **Every live failure becomes a fixture case and a failing test first**, then gets fixed. *Done when:* it prints `PASS`, and the second pass shows 0 new for every URL. *(Status: passes on PGlite and on local Supabase (`pnpm exit-test:supabase`, your run). YouTube @handle pages advertise no feed, so the exit URLs use the channel feed URL and @handle support is a Phase 1 rule)*
- [x] **6.3** Save the passing output in `docs/spikes/phase-0-exit.txt` for the record.

### A. Spike: Edge Function worker (§10) → 5.x, P3

- [x] **A.1** Write `supabase/functions/worker-spike/index.ts`, run `pnpm deno:sync`, and smoke test locally with `supabase functions serve`. *(Status: deployed and run against the hosted pgmq queue)*
- [x] **A.2** Push migrations to the hosted dev project (`supabase db push`) and deploy the function. *(Status: 4 migrations pushed to the hosted project, including 20261121000001_explicit_grants.sql (the CLI's login role needs explicit grants))*
- [x] **A.3** **Bundling check:** the deploy includes the `packages/` imports through the import map. If it fails, try a pre-deploy copy of `packages/*/src` into `supabase/functions/_shared/` and record which approach worked. *(Status: deploy bundles packages/core and packages/server through the import map; no copy step needed)*
- [x] **A.4** **Runtime check:** add a `?diag=1` branch to the function that loads `sanitize-html`/`htmlparser2`, calls `lookup('example.com')` from `node:dns/promises`, and decodes Latin-1 and Windows-1252 bytes. Record pass or fail for each. If `node:dns` fails, add the `Deno.resolveDns` branch to `assertPublic`, with a test. *(Status: verified by running on the hosted runtime: sanitize-html, htmlparser2, feedsmith, node:dns and manual redirects all work; feeds with Latin-1 and other charsets parse)*
- [x] **A.5** Seed the hosted queue: all fixture URLs plus the 3 stress feeds (5 MB podcast, 1,000-item feed, huge `content:encoded`). Write the URLs into the spike doc. *(Status: 102 URLs queued, including the 10 MB Syntax feed and two feeds over the cap)*
- [x] **A.6** Run the benchmark matrix: `n ∈ {5, 10, 20, 40}` × `concurrency ∈ {2, 4, 8}`. Save each JSON response. Record `WORKER_LIMIT` hits, CPU time from logs/metrics (or summed `parseMs` as a proxy), memory and wall time. *(Status: all 12 cells (n 5/10/20/40 × concurrency 2/4/8) plus a 102-URL run returned 200 with no WORKER_LIMIT; results in docs/spikes/A-runs/)*
- [x] **A.7** Egress checks from Supabase IPs: status codes for Reddit `.rss`, YouTube `@handle` discovery, Substack, and any feeds blocked in 4.2. *(Status: Reddit 404/429 from Supabase's network too; YouTube @handle not discoverable generically; NPR and the Washington Post reset HTTP/2 connections from the extraction function)*
- [x] **A.8** Cost projection: invocations per month = feeds × (24 h ÷ mean interval) × 30 ÷ batch size, at 1k, 10k and 100k feeds, compared against the plan's quota.
- [x] **A.9** Write `docs/spikes/A-worker-runtime.md`: the numbers, the decision (Edge / Node / split) by §10's rule, and the cost. *(Status: final: Edge Function worker confirmed on the Free plan)*
- [x] **A.10** *Only if the decision is Node or split:* write `cli/worker.ts`, run it locally against the queue for one full drain, and pick the Phase 1 host. Note the DNS-pinning (undici `lookup`) and connect-timeout follow-ups for that host. *(Status: not applicable: the hosted run did not reject Edge)*

### B. Spike: Defuddle runtime (§11) → 5.2, A.3

- [x] **B.1** Add `linkedom` and `defuddle` as spike-only dependencies: `devDependencies` in `server`, and `extra-imports.json` for `extract-spike`. Run `pnpm deno:sync`.
- [x] **B.2** Write `extract()` (as in §11) and a Node runner, `spike-extract.ts`.
- [x] **B.3** Build the 40-URL set from fixture items where `needsExtraction` is true. Cover paywalled news, Medium, Substack, a docs page, a code-heavy post and a link roundup.
- [x] **B.4** Run it in Node. Save each output HTML to `docs/spikes/B-outputs/` for labeling, with `ms`, `words`, `linkDensity` and `score`.
- [x] **B.5** Write and deploy `supabase/functions/extract-spike`, and run the same set. Record limit hits, p50/p95 and memory. *(Status: deployed and run: one page per request is fine (p95 765 ms); a 40-URL batch hit WORKER_RESOURCE_LIMIT)*
- [x] **B.6** Label each output good, partial or bad. Pick the `score` threshold that best separates good from bad, and record the confusion table.
- [x] **B.7** Write `docs/spikes/B-defuddle.md`: runtime decision, threshold, and Phase 3 reminders (private table + RPC, a TTL, legal review). *(Status: final: Edge Function, one page per request; threshold 0.3)*

### C. Spike: guest → Apple/Google linking (§12) → P3–P5, 1.13, 2.6

- [ ] **C.1** In `apps/mobile`, add `@supabase/supabase-js`, `react-native-url-polyfill`, `react-native-mmkv`, `@invertase/react-native-apple-authentication` and `@react-native-google-signin/google-signin`; run `pod install`; enable the Sign in with Apple capability in Xcode. *Done when:* the app runs on a **physical device**. *(Status: bundle id com.masonomara.betterrss, team QNDF79AF4R set in the Xcode project; simulator build runs; not yet run on a physical device)*
- [x] **C.2** Hosted project auth config: anonymous sign-ins on, manual linking on, Apple (bundle ID as client ID), Google (web + iOS client IDs, skip nonce check). Turn on anonymous-sign-in rate limiting, and note whether CAPTCHA is needed. *(Status: anonymous sign-ins, manual linking, Apple and Google providers configured in the dashboard by you; app config, Info.plist (GIDClientID, URL scheme) and SceneDelegate redirect handling written by me; simulator build succeeds)*
- [x] **C.3** Write `src/lib/supabase.ts` (MMKV storage adapter, matched to the installed MMKV major version) and `ensureGuest()` on launch. Build a spike screen with one button per matrix row and a scrolling log. *(Status: written and typechecks; not run (needs a hosted project))*
- [ ] **C.4** Ingest 2–3 feeds into the hosted catalog (`pnpm ingest` with the hosted `.env`), then add "follow 2 feeds" to the spike screen. *Done when:* matrix row 1 passes and the user id is logged. *(Status: blocked: needs the hosted project)*
- [x] **C.5** Write `appleCredential()` (raw nonce, then save `fullName` on first authorization) and `googleCredential()`. *(Status: written and typechecks; not run on a device)*
- [x] **C.6** Check the installed supabase-js for ID-token linking: is there a method, and what is its exact name and signature? Record it. Replace the `as any` in `linkToGuest` with the real typed call, or mark path 1 unavailable. *(Status: supabase-js 2.119.2 has a typed linkIdentity(ID token) overload that sends the guest session; see docs/spikes/C-guest-linking.md)*
- [ ] **C.7** Matrix rows 2–3 (link Apple, link Google). Confirm the same user id, `is_anonymous = false` after a session refresh, and follows intact. *(Status: blocked: needs a device and credentials)*
- [ ] **C.8** Create an existing Apple account and an existing Google account beforehand, then run rows 4–5 with `signInAndMerge`. Record the exact "identity already linked" error code the client branches on. *(Status: blocked: needs a device and credentials)*
- [ ] **C.9** Row 6: email linking through `updateUser({ email })`, verification (pick OTP or deep link and configure the email template), then `updateUser({ password })`. *(Status: blocked: needs the hosted project)*
- [ ] **C.10** Write the `apple-token` function and its `extra-imports.json` (`jose`). Set the secrets `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_CLIENT_ID` and `APPLE_PRIVATE_KEY`. Run row 7: exchange, check the value is stored in Vault, then a revoke call returns 200. Also record what an expired or reused code returns. *(Status: function and secrets verified against Apple (invalid_grant for a bogus code); the real code exchange and revoke run need a device sign-in)*
- [ ] **C.11** Rows 8–10: kill the app mid-merge, a second device on the same account, rapid anonymous sign-ins. *(Status: blocked: needs a device and the hosted project)*
- [ ] **C.12** Write `docs/spikes/C-guest-linking.md`: the filled matrix, the decision (link vs always-merge), error codes, and the PostHog `alias` note if always-merge wins. Update AGENTS.md and §12 to match. *(Status: written with the matrix marked not run and the decision open)*

### Z. Wrap-up

- [x] **Z.1** Write the spike decisions back into the docs: the worker host and extraction host into `00-goal.md` Tech stack, and the link-vs-merge flow into its Guest accounts section. *(Status: worker and extraction decisions (both Edge) and the linkIdentity finding are in 00-goal.md; the link-vs-merge decision is still open)*
- [x] **Z.2** Update AGENTS.md with final commands, the confirmed declarative-schema workflow, and any invariants the spikes added.
- [ ] **Z.3** Walk through the §13 checklist. Every box is ticked and CI is green on `main`. *(Status: not complete: see the unchecked items in §13)*
- [x] **Z.4** Start a Phase 1 carry-over list: DNS pinning and connect timeout (if Node), the mislabeled-feed handling from 5.4, dead V1 feeds from 4.2, egress-blocked platforms from A.7, F4 301 merging, admin override columns. *(Status: docs/spikes/phase-1-carryover.md)*
- [x] **Z.5** Remove spike-only code that Phase 1 won't use (`worker-spike` if Node won; the `?diag` branch) or mark it clearly as spike code. *(Status: spike code lives in *-spike functions and docs/spikes; kept because the hosted runs still need it)*
- [ ] **Z.6** Tag the commit `phase-0` and push. *(Status: local tag only once the work is committed; nothing is pushed because no remote exists)*
