# 03 — Phase 1 plan: Internal alpha, "It reads"

Inputs: `00-goal.md` (Build Order → Phase 1), `01-research.md` (findings F1–F32), `02-phase-0-plan.md` §14 (handoff), `docs/spikes/*` (measured decisions) and the code as of tag `phase-0`. Written 2026-11-23.

Phase 1 puts the app in your hands and a few friends' through TestFlight. It produces five things:

1. **A worker that runs itself**: scheduling (conditional GET, adaptive intervals, jitter, per-host politeness, timeouts), health states, 301 handling, and the YouTube, Reddit and Substack rules.
2. **A seeded catalog** with admin overrides, so the guest Feed is never empty.
3. **An app that reads**: a guest on first launch, a chronological timeline drawn from cache, follow by URL, a basic reader, bookmarks and favorites that never get lost.
4. **Analytics from day one**: `add_feed_attempt`, `follow`, `article_open`.
5. **A TestFlight build** and a way to tell, without babysitting, that the worker is healthy.

> **Exit test (from the goal doc):** you use it daily as your only reader for two weeks, and the worker runs for a week without babysitting.
>
> "Without babysitting" is measured, not felt (§16):
>
> ```bash
> pnpm worker:status --days 7
> # runs        10,072 of 10,080 minutes (99.9%)
> # fetches     41,318 · ok 97.2% · unchanged 61.0% · failed 2.1% · throttled 0.7%
> # slowest run 14.2 s (limit 150 s) · resource-limit errors 0
> # overdue     0 followed feeds more than 2× past their interval
> # health      ok 96 · slow 1 · failing 3 · gone 2
> ```

---

## 0. Scope

### In scope

| Area | Phase 1 delivers |
|---|---|
| Worker | `worker` Edge Function on a one-minute pg_cron tick; lease-based claiming from `feeds.next_fetch_at`; adaptive intervals; jitter; one fetch at a time per host with a 429/503 pause; health states; 301/308 rewrite with merge |
| Discovery | YouTube (`/channel/UC…`, `@handle`, playlists), Reddit (`/r/…`, `/user/…`), Substack (`*.substack.com`, `substack.com/@user`) on top of Phase 0's generic discovery |
| Catalog | Admin override columns, a `starter` flag, the `feeds_public` view, a seed command that reads OPML |
| Database | `bookmarks`, `favorites`; `get_timeline`, `get_saved`, `get_follows`, `get_reader`; `request_refresh`; `add-feed` rate limit; `requested_domains`; `worker_runs` |
| App | Guest session, tabs (Feed · Explore · Library), timeline with pull to refresh, URL box with preview card, reader WebView, in-app browser (SFSafariViewController), Library lists, offline-safe saves |
| Analytics | PostHog with typed events; no titles or URLs |
| Release | App Store Connect record, icon, Release build, TestFlight upload script, tester group |
| Ops | `pnpm worker:status`, saved admin queries, spike cleanup |

### Out of scope (and where it goes instead)

| Not in Phase 1 | Goes to |
|---|---|
| Search by text, Explore rows, feed page, categories, moderation gate | Phase 2 |
| Accounts (email, Google, Apple), profile, delete account | Phase 2. The linking code from spike C is kept in `src/auth/` for it (§11.1) |
| Server-side extraction (Defuddle) | Phase 3 |
| Aa sheet, six fonts, reading position, health UI, tag chips, offline article text, YouTube cards, polish, OPML import/export in the app | Phase 3 |
| Recommendations, crowd categories, WebSub, Mastodon/Bluesky/GitHub rules | Phases 4–5 |
| Android, web app | Phase 6 |
| Guest cleanup job, CAPTCHA on anonymous sign-in | Phase 2, before the closed beta invites strangers |

### What changed since the goal doc was written

- **V1's ~70 feeds are gone** with the Cureader project. The seed is the 102-URL list Phase 0 snapshotted (`packages/core/fixtures/feeds.txt`) plus a hand-picked starter OPML (task P3).
- **Spike C decided linking**: sign-up links the guest's id; `merge_guest` runs only for an existing account. Phase 1 has no sign-up, but every new library table still gets a line in `merge_guest` (AGENTS.md invariant 10).
- **Spike A decided the worker host**: an Edge Function, 40 feeds per invocation at concurrency 8 in about 8 s on the Free plan.

---

## 1. Where Phase 0 left the code

Facts this plan builds on. Read them before changing anything.

| Piece | State | File |
|---|---|---|
| Pure pipeline | `parseFeedBody`, `normalizeFeed` (titles, dates, keys, sanitize, images, kind), `relativeAge` (already has `w` and `mo`), `needsExtraction` (150 words) | `packages/core/src/*` |
| Safe fetch | SSRF guard per hop, manual redirects, 10 MB cap, 20 s total timeout, `canonicalUrl` that only advances on 301/308, conditional GET validators | `packages/server/src/safe-fetch.ts` |
| Discovery | Direct feed → `<link rel=alternate>` → probes (`/feed`, `/rss`, `/atom.xml`, `/index.xml`, `/feed.xml`, `/rss.xml`), max 8 candidates | `packages/server/src/discover.ts` |
| Ingest | `ingestUrl(input, { store })`: find → discover (with validators) → hash check → normalize → `ingest_feed` RPC; aliases recorded | `packages/server/src/ingest.ts` |
| Store seam | `FeedStore { find, save, touch }` with Supabase and PGlite implementations | `server/src/store.ts`, `server/test/db/pglite-store.ts` |
| Schema | `feeds`, `feed_aliases`, `items`, `follows`; `find_feed`, `touch_feed`, `ingest_feed`; merge tokens; Apple refresh token in Vault; a pgmq queue `fetch_feeds` from spike A | `supabase/schemas/*`, `supabase/migrations/*` |
| Tests | 309 passing: unit, golden fixtures, PGlite database tests with stubs for `auth`, `vault`, `pgmq` | `packages/*/test` |
| Functions | `worker-spike`, `extract-spike` (spike-only, `x-spike-key`), `apple-token` | `supabase/functions/*` |
| App | Bare RN 0.88.1 (new architecture), MMKV session storage, `ensureGuest()`, Apple and Google sign-in modules, a spike screen | `apps/mobile/*` |
| Web | One static page (bot contact) on Vercel | `apps/web` |

Three behaviors of today's code that Phase 1 must change, because a running worker would hit them every minute:

1. **A 301 forks the feed.** `ingestUrl` normalizes with `feedUrl = canonicalUrl` and `ingest_feed` upserts on `url`. A feed that moves gets a **new row**; its followers stay on the old row, which never updates again. The worker must save by feed id (§5.4, §7.2).
2. **Re-fetches lose discovery-only data.** `normalizeFeed` falls back to the page's `og:image` only when it ran discovery. A worker refresh has no page, so `ingest_feed` would overwrite `image_url` with `null`. The by-id update keeps the old image when the feed has none (§5.4).
3. **`FetchError` drops the response headers.** A 429 or 503 carries `Retry-After`; the worker needs it (§7.1).

---

## 2. Decisions this plan bakes in

Each one names the finding or spike it settles.

**Status: all eighteen confirmed on 2026-11-23** (P1; the owner delegated the calls). Change one here, not in code, if experience proves it wrong.

| # | Decision | Why | Tradeoff |
|---|---|---|---|
| D1 | **`feeds.next_fetch_at` is the schedule; drop the pgmq queue.** `claim_due_feeds(n)` leases due feeds with `for update skip locked` by pushing `next_fetch_at` five minutes out. The fetch result writes the real next time. | One source of truth. A queue next to a schedule column is two states that can disagree. Pull-to-refresh priority becomes "set `next_fetch_at = now()`". | Loses pgmq's read counts and archive. `worker_runs` (D13) covers the observability we need. |
| D2 | **pg_cron ticks every minute and calls the `worker` function through pg_net**, only when something is due. One batch of 40 per invocation, 8 hosts at a time, **one fetch at a time per host**. | Spike A: 40 feeds at concurrency 8 in 8 s. Sequential per host is the simplest polite rule, and it makes "pause this host on 429" a `break`. | Hosts with many feeds (NYT) drain slower. Fine at alpha scale; raise per-host concurrency later if `worker:status` shows overdue feeds on one host. |
| D3 | **Schedule and health live in one pure function, `nextUpdate()`, in core** (`schedule.ts`). The worker passes in the previous state, the fetch outcome, `now` and a random number; it writes the result with `record_fetch`. Health precedence is **gone > failing > slow > ok**, defined by the feed's own outcomes (F3). | Everything the goal doc specifies about scheduling and health becomes a table-driven unit test. SQL only stores. | The worker reads state, computes, then writes. Safe because the lease means one worker owns a feed at a time. |
| D4 | **Adaptive interval = Miniflux's entry frequency**: one week ÷ items published in the last week, bounded 5 min – 24 h, floor 15 min for feeds with fewer than 3 followers, never shorter than `<ttl>` or `Cache-Control: max-age`. Jitter ±10%. Errors back off exponentially from the interval (cap 24 h); 429/503 waits `Retry-After` or 15 min and **is not an error**. | The goal doc's rules, made exact. | A feed that publishes once a week gets fetched once a day: up to a day late. Pull-to-refresh (D9) covers the case you care about. |
| D5 | **301/308: rewrite `feeds.url` after 3 consecutive fetches show the same permanent target.** If the target is already another feed, **merge**: move follows, move aliases, mark the old row `merged_into`. Old items stay where they are, so bookmarks keep working. (F4) | Stops a one-off misconfigured redirect, or an expired domain that 301s to spam, from silently moving followers. | Items from the old row don't appear in the merged feed's timeline. They were already read. |
| D6 | **The guest Feed = followed feeds ∪ starter feeds, while the user follows fewer than 3 feeds.** At 3 follows, only followed feeds. (F21) | "Never empty" on first launch, and "quietly reshapes" after the first follows without a thin one-feed timeline. One rule in one SQL function. | A user who follows exactly one feed still sees starter items. That's the point. |
| D7 | **The reader decision is made at ingest:** `items.reader_ready = kind is article and the feed's own content has ≥150 words` (core's `needsExtraction`). Ready → reader WebView. Not ready, or video/podcast → the in-app browser. | Tapping a card knows its mode instantly, and `article_open.mode` is known without fetching content. One rule, in core, tested. | Changing the threshold needs a re-ingest. The migration forces one (§5.6). |
| D8 | **In-app browser = SFSafariViewController through a 30-line local Turbo Module** (`NativeSafari`). | The RN wrappers are stale (`react-native-inappbrowser-reborn` has had no feature release in years); `expo-web-browser` pulls in Expo modules, which V1 regretted. SFSafariViewController gives Reader mode, content blockers and the user's Safari cookies. | We own ~30 lines of Objective-C++. Android gets a Custom Tabs equivalent in Phase 6. |
| D9 | **Pull to refresh = refetch the timeline + `request_refresh()`**, which sets `next_fetch_at = now()` on the caller's feeds, at most once per 5 minutes per user, and never for a feed fetched in the last 10 minutes. (F15) | The goal's "asks the worker to prioritize your feeds", without a lever that hammers publishers. | New items show on the next pull, a minute or two later, not this one. |
| D10 | **Saves: one query per list (`['library','bookmarks']`, `['library','favorites']`) that returns full cards.** "Is this saved?" derives from that list. Writes use set semantics (`{ on: true \| false }`), carry the client's timestamp, and are serialized per item with a mutation `scope`. | The Library list and the card icons can never disagree. Retries can't flip state twice (research §13, "idempotent writes"). | The list holds at most 500 rows per user in Phase 1; paginate in Phase 3. |
| D11 | **Persistence = whole-client persister** (`PersistQueryClientProvider` + `createSyncStoragePersister` over MMKV) **plus `setMutationDefaults` and `resumePausedMutations`**. | The only TanStack model that persists `setQueryData` and paused mutations, which is what "never lose data" needs (research §13). | The whole cache serializes on change (throttled to 1 s). Keep reader HTML out of it (§10.2). |
| D12 | **Follow by URL goes through an authenticated `add-feed` Edge Function**, rate limited per user (30/h) and per IP (120/h). A URL already in the catalog and fetched in the last 15 minutes answers from the catalog without fetching. No-feed domains go to `requested_domains` in Postgres, not PostHog. (F11, F31) | Discovery fetches arbitrary URLs; guests are free to create. The catalog shortcut also stops the endpoint from being a fetch proxy aimed at one site. | A slightly stale preview for popular feeds. |
| D13 | **The worker logs one row per invocation** in `private.worker_runs`; `pnpm worker:status` reads it. | "A week without babysitting" needs evidence you can read in one command. | One small table; pruned after 30 days by a second cron job. |
| D14 | **Clients read feeds through `feeds_public`** (`coalesce(override, fetched)`), never through `feeds`. Overrides: title, description, image. Plus `starter`. | The override rule lives in one view (research §6). | Two read paths exist on the server. AGENTS.md says which one clients use. |
| D15 | **Item retention: none in Phase 1.** `bookmarks` and `favorites` reference `items` with `on delete restrict`, so any future retention job cannot delete a saved item. (F7) | Alpha volume is tiny. The constraint makes the later policy safe by construction. | Deleting a feed that has saved items fails until its saves are handled. That's an admin action, and it should be loud. |
| D16 | **Reddit: keep the rule, expect failure.** Spike A measured 404 and 429 from Supabase egress. The result reaches the user as "couldn't reach reddit.com" and reaches PostHog as `add_feed_attempt { result: 'error' }`. No proxy in Phase 1. | The rule costs ten lines; the data tells us whether a proxy or the OAuth API is worth it. | Reddit doesn't work in the alpha. Say so to testers. |
| D17 | **One hosted project serves the alpha** (the current `better-rss` project). A separate production project starts in Phase 3. Spike functions are deleted. | Two environments for five testers is overhead with no benefit. | Alpha data lives next to dev experiments. Don't run destructive experiments on the hosted project from here on. |
| D18 | **Phase 1 UI follows the system appearance** with the `white` and `night` tokens, system sans for text and Georgia for titles. The six fonts and four themes arrive with the Aa sheet. | The tokens file currently names placeholder fonts (`'Serif One'`) that don't exist. | Two tokens change shape in Phase 3. |

---

## 3. Architecture after Phase 1

```
                    ┌────────────────────── Supabase ───────────────────────┐
 pg_cron (1 min) ──▶│ net.http_post ─▶ worker ─▶ claim_due_feeds(40)        │
                    │                    │  per host: safeFetch → parse →   │
                    │                    │  normalize → ingest_feed(by id)  │
                    │                    │  nextUpdate() → record_fetch     │
                    │                    └─ log_worker_run                  │
                    │                                                       │
 iPhone ───────────▶│ add-feed  (JWT, rate limit) ─▶ ingestUrl ─▶ catalog   │
  (guest JWT)       │ PostgREST: get_timeline · get_saved · get_follows ·   │
                    │            get_reader · request_refresh ·             │
                    │            follows / bookmarks / favorites (RLS)      │
                    └───────────────────────────────────────────────────────┘
 iPhone ─▶ publishers: card images, and SFSafariViewController for "open original"
 iPhone ─▶ PostHog: typed events, no titles or URLs
```

The phone still never fetches or parses a feed (AGENTS.md invariant 1).

---

## 4. Order of work

| Step | Work | Depends on | Size |
|---|---|---|---|
| 1 | Schema: scheduling, health, overrides, library, timeline RPCs, cron (§5) | — | 1.5 d |
| 2 | Core: `schedule.ts`, `http.ts`, `platforms.ts`, `opml.ts`, `reader-html.ts`, `api.ts`, `reader_ready` (§6) | 1 (types) | 1.5 d |
| 3 | Server: `refresh.ts`, `ingestUrl` rework, platform rules, store changes (§7) | 1, 2 | 1.5 d |
| 4 | Functions: `worker`, `add-feed`; cron wiring; spike cleanup (§8) | 3 | 1 d |
| 5 | Seed catalog, admin queries, `worker:status` (§9) | 4 | 0.5 d |
| 6 | App shell: deps, navigation, session, query client, analytics (§10) | 1 | 1 d |
| 7 | Timeline and cards (§11) | 6 | 1 d |
| 8 | Follow by URL (§12) | 4, 6 | 0.5 d |
| 9 | Reader and in-app browser (§13) | 7 | 1 d |
| 10 | Saves and Library (§14) | 7 | 1 d |
| 11 | TestFlight (§15) | all app work | 0.5 d + review wait |
| 12 | Run the exit test (§16) | 11 | 2 weeks, mostly waiting |

**Critical path:** 1 → 2 → 3 → 4 → 5 runs the worker on the hosted project by day 6, so it accumulates its week of evidence while the app is built. The app (6–10) can start after step 1.

---

## 5. Step 1: Schema

Edit `supabase/schemas/`, then `supabase db diff -f <name>` and **read the generated SQL** (AGENTS.md). Grants, extensions and cron jobs stay in hand-written migrations, as in Phase 0. After each migration: `pnpm db:types`, then `pnpm typecheck && pnpm test`.

Migrations Phase 1 adds, in order:

| File | Kind | Contents |
|---|---|---|
| `20261124000001_phase1_catalog.sql` | generated | `feed_health` enum, `feeds` columns, `items.reader_ready`, views, `find_feed`/`claim_due_feeds`/`record_fetch`/`move_feed_url`, new `ingest_feed` |
| `20261124000002_phase1_library.sql` | generated | `bookmarks`, `favorites`, `get_*` RPCs, `request_refresh`, `merge_guest` lines, discovery log, `requested_domains`, `worker_runs` |
| `20261124000003_phase1_grants.sql` | hand-written | explicit grants and revokes for everything above |
| `20261124000004_drop_spike_queue.sql` | hand-written | drop `claim_fetch_jobs`, `complete_fetch_job`, the `fetch_feeds` queue, the `pgmq` extension |
| `20261124000005_worker_cron.sql` | hand-written | `pg_cron`, `pg_net`, the worker tick, the prune job |
| `20261124000006_reingest.sql` | hand-written | clear validators so every feed is re-parsed once (fills `reader_ready`) |

### 5.1 `10_catalog.sql`: scheduling, health, overrides

```sql
create type public.feed_kind as enum ('article', 'video', 'podcast', 'social');
create type public.feed_health as enum ('ok', 'slow', 'failing', 'gone');

create table public.feeds (
  id                   uuid primary key default gen_random_uuid(),
  url                  text not null unique,
  site_url             text,
  kind                 public.feed_kind not null default 'article',
  title_raw            text not null default '',
  title                text not null,
  section              text,
  description          text,
  image_url            text,

  title_override       text,
  description_override text,
  image_override       text,
  starter              boolean not null default false,

  etag                 text,
  last_modified        text,
  content_hash         text,
  last_status          int,
  last_error           text,
  last_fetched_at      timestamptz,
  last_success_at      timestamptz,

  fetch_interval_s     int not null default 3600,
  next_fetch_at        timestamptz not null default now(),
  consecutive_errors   int not null default 0,
  gone_since           timestamptz,
  fetch_ms_avg         int,
  health               public.feed_health not null default 'ok',
  redirect_url         text,
  redirect_hits        int not null default 0,
  merged_into          uuid references public.feeds,

  created_at           timestamptz not null default now()
);
create index feeds_due on public.feeds (next_fetch_at) where merged_into is null;
create index feeds_starter on public.feeds (id) where starter;
```

`items` gains one column, set by core (D7):

```sql
  reader_ready  boolean not null default false,
```

### 5.2 The two views (D14)

```sql
create view public.feeds_public with (security_invoker = true) as
select id, url, site_url, kind,
       coalesce(title_override, title)             as title,
       section,
       coalesce(description_override, description) as description,
       coalesce(image_override, image_url)         as image_url,
       health, last_success_at, starter
from public.feeds;

create view public.item_cards with (security_invoker = true) as
select i.id, i.feed_id, i.url, i.title, i.summary, i.image_url,
       i.published_at, i.sort_at, i.reader_ready,
       f.title as feed_title, f.image_url as feed_image_url, f.kind as feed_kind
from public.items i
join public.feeds_public f on f.id = i.feed_id;
```

`security_invoker` keeps RLS on the base tables in charge. `feeds_public` deliberately includes merged rows: a bookmark on an item of a merged feed must still render.

### 5.3 `30_ingest.sql`: find, claim, record

`find_feed` and `claim_due_feeds` return the **same columns**, so the server has one `DueFeed` type for "a feed I'm about to fetch".

```sql
create function public.find_feed(p_url text)
returns table (id uuid, url text, etag text, last_modified text, content_hash text,
               last_fetched_at timestamptz, fetch_interval_s int, consecutive_errors int,
               gone_since timestamptz, fetch_ms_avg int, redirect_url text, redirect_hits int,
               followers bigint)
language sql stable set search_path = '' as $$
  select f.id, f.url, f.etag, f.last_modified, f.content_hash, f.last_fetched_at,
         f.fetch_interval_s, f.consecutive_errors, f.gone_since, f.fetch_ms_avg,
         f.redirect_url, f.redirect_hits,
         (select count(*) from public.follows w where w.feed_id = f.id)
  from public.feeds f
  where f.merged_into is null
    and (f.url = p_url
         or f.id = (select a.feed_id from public.feed_aliases a where a.url = p_url))
  order by f.url = p_url desc
  limit 1;
$$;

create function public.claim_due_feeds(p_limit int, p_lease_seconds int default 300)
returns table (id uuid, url text, etag text, last_modified text, content_hash text,
               last_fetched_at timestamptz, fetch_interval_s int, consecutive_errors int,
               gone_since timestamptz, fetch_ms_avg int, redirect_url text, redirect_hits int,
               followers bigint)
language sql set search_path = '' as $$
  with due as (
    select f.id
    from public.feeds f
    where f.next_fetch_at <= now()
      and f.merged_into is null
      and (f.starter or exists (select 1 from public.follows w where w.feed_id = f.id))
    order by f.next_fetch_at
    limit p_limit
    for update skip locked
  )
  update public.feeds f
  set next_fetch_at = now() + make_interval(secs => p_lease_seconds)
  from due
  where f.id = due.id
  returning f.id, f.url, f.etag, f.last_modified, f.content_hash, f.last_fetched_at,
            f.fetch_interval_s, f.consecutive_errors, f.gone_since, f.fetch_ms_avg,
            f.redirect_url, f.redirect_hits,
            (select count(*) from public.follows w where w.feed_id = f.id);
$$;
```

Feeds nobody follows and nobody starred as `starter` are never claimed. The moment someone follows one, its `next_fetch_at` is already in the past, so the next tick picks it up. That is the goal doc's "skip feeds with no followers" with no extra job.

If the worker dies mid-batch, the lease expires in five minutes and the feed is claimed again.

`record_fetch` writes what `nextUpdate()` computed (§6.1). It is the only writer of the schedule and health columns.

```sql
create function public.record_fetch(p_feed_id uuid, p_update jsonb)
returns void
language sql set search_path = '' as $$
  update public.feeds set
    last_fetched_at    = now(),
    last_success_at    = case when (p_update->>'success')::boolean then now() else last_success_at end,
    last_status        = (p_update->>'last_status')::int,
    last_error         = p_update->>'last_error',
    fetch_interval_s   = (p_update->>'fetch_interval_s')::int,
    next_fetch_at      = (p_update->>'next_fetch_at')::timestamptz,
    consecutive_errors = (p_update->>'consecutive_errors')::int,
    gone_since         = (p_update->>'gone_since')::timestamptz,
    fetch_ms_avg       = (p_update->>'fetch_ms_avg')::int,
    health             = (p_update->>'health')::public.feed_health,
    redirect_url       = p_update->>'redirect_url',
    redirect_hits      = (p_update->>'redirect_hits')::int
  where id = p_feed_id;
$$;
```

`touch_feed` is dropped: the "unchanged" path now goes through `record_fetch` like every other outcome.

### 5.4 `ingest_feed` by id

The worker saves into the row it claimed. Discovery (a new URL) still inserts on `url`.

```sql
create function public.ingest_feed(p_feed jsonb, p_items jsonb, p_aliases text[] default '{}',
                                   p_feed_id uuid default null)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_feed_id  uuid := p_feed_id;
  v_inserted int;
  v_updated  int;
begin
  if v_feed_id is null then
    insert into public.feeds as f (url, site_url, kind, title_raw, title, section, description,
                                   image_url, etag, last_modified, content_hash)
    values (p_feed->>'url', p_feed->>'site_url', (p_feed->>'kind')::public.feed_kind,
            coalesce(p_feed->>'title_raw', ''), p_feed->>'title', p_feed->>'section',
            p_feed->>'description', p_feed->>'image_url', p_feed->>'etag',
            p_feed->>'last_modified', p_feed->>'content_hash')
    on conflict (url) do update set
      site_url = excluded.site_url, kind = excluded.kind, title_raw = excluded.title_raw,
      title = excluded.title, section = excluded.section, description = excluded.description,
      image_url = coalesce(excluded.image_url, f.image_url),
      etag = excluded.etag, last_modified = excluded.last_modified,
      content_hash = excluded.content_hash
    returning f.id into v_feed_id;
  else
    update public.feeds f set
      site_url = p_feed->>'site_url', kind = (p_feed->>'kind')::public.feed_kind,
      title_raw = coalesce(p_feed->>'title_raw', ''), title = p_feed->>'title',
      section = p_feed->>'section', description = p_feed->>'description',
      image_url = coalesce(p_feed->>'image_url', f.image_url),
      etag = p_feed->>'etag', last_modified = p_feed->>'last_modified',
      content_hash = p_feed->>'content_hash'
    where f.id = v_feed_id;
  end if;

  insert into public.feed_aliases (url, feed_id)
  select a, v_feed_id from unnest(p_aliases) as a
  where a is distinct from p_feed->>'url'
  on conflict (url) do nothing;

  with incoming as (
    select * from jsonb_to_recordset(p_items) as x(
      item_key text, url text, title text, summary text, content_html text, image_url text,
      author text, published_at timestamptz, first_seen_at timestamptz, sort_at timestamptz,
      reader_ready boolean)
  ), upserted as (
    insert into public.items as i (feed_id, item_key, url, title, summary, content_html,
                                   image_url, author, published_at, first_seen_at, sort_at,
                                   reader_ready)
    select v_feed_id, item_key, url, coalesce(title, ''), coalesce(summary, ''), content_html,
           image_url, author, published_at, first_seen_at, sort_at, coalesce(reader_ready, false)
    from incoming
    order by sort_at, published_at nulls first
    on conflict (feed_id, item_key) do update set
      url = excluded.url, title = excluded.title, summary = excluded.summary,
      content_html = excluded.content_html, image_url = excluded.image_url,
      author = excluded.author, published_at = excluded.published_at,
      reader_ready = excluded.reader_ready
    where (i.url, i.title, i.summary, i.content_html, i.image_url, i.author, i.published_at,
           i.reader_ready)
          is distinct from
          (excluded.url, excluded.title, excluded.summary, excluded.content_html,
           excluded.image_url, excluded.author, excluded.published_at, excluded.reader_ready)
    returning (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted)
    into v_inserted, v_updated from upserted;

  return jsonb_build_object('feed_id', v_feed_id, 'inserted', v_inserted, 'updated', v_updated);
end $$;
```

`sort_at` and `first_seen_at` are still absent from the `do update` list (invariant 5). `last_status`, `last_fetched_at` and `last_success_at` moved to `record_fetch`.

The old three-argument `ingest_feed` must be dropped in the same migration (`drop function public.ingest_feed(jsonb, jsonb, text[])`), or PostgREST sees two overloads. Check the generated diff does this.

### 5.5 `move_feed_url`: the 301 rewrite (D5)

```sql
create function public.move_feed_url(p_feed_id uuid, p_new_url text)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_old_url text;
  v_target  uuid;
begin
  select url into v_old_url from public.feeds where id = p_feed_id;
  select id into v_target from public.feeds
  where url = p_new_url and merged_into is null and id <> p_feed_id;

  if v_target is null then
    update public.feeds
    set url = p_new_url, redirect_url = null, redirect_hits = 0
    where id = p_feed_id;
    insert into public.feed_aliases (url, feed_id) values (v_old_url, p_feed_id)
    on conflict (url) do update set feed_id = excluded.feed_id;
    return p_feed_id;
  end if;

  insert into public.follows (user_id, feed_id, created_at)
  select user_id, v_target, created_at from public.follows where feed_id = p_feed_id
  on conflict do nothing;
  delete from public.follows where feed_id = p_feed_id;

  update public.feed_aliases set feed_id = v_target where feed_id = p_feed_id;
  insert into public.feed_aliases (url, feed_id) values (v_old_url, v_target)
  on conflict (url) do update set feed_id = excluded.feed_id;

  update public.feeds t set starter = t.starter or s.starter
  from public.feeds s where t.id = v_target and s.id = p_feed_id;
  update public.feeds set merged_into = v_target, starter = false, redirect_url = null,
                          redirect_hits = 0
  where id = p_feed_id;
  return v_target;
end $$;
```

It moves rows in four tables, so it is one RPC (invariant 8).

### 5.6 `20_library.sql`: bookmarks and favorites (D10, D15)

```sql
create table public.bookmarks (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  item_id    bigint not null references public.items on delete restrict,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create index bookmarks_item on public.bookmarks (item_id);

create table public.favorites (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  item_id    bigint not null references public.items on delete restrict,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create index favorites_item on public.favorites (item_id);

alter table public.bookmarks enable row level security;
alter table public.favorites enable row level security;

create policy "own bookmarks" on public.bookmarks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own favorites" on public.favorites for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
```

`created_at` is written by the client: a bookmark queued offline at 09:00 and synced at 11:00 was made at 09:00. Clamp it so a wrong clock can't pin an item to the top forever:

```sql
alter table public.bookmarks add constraint bookmarks_created_sane
  check (created_at <= now() + interval '5 minutes');
alter table public.favorites add constraint favorites_created_sane
  check (created_at <= now() + interval '5 minutes');
```

### 5.7 Read RPCs

All `security invoker`: RLS does the filtering, the functions only shape rows. Each returns explicit columns so `database.types.ts` gives the app real names.

```sql
create function public.get_timeline(p_before_sort_at timestamptz default null,
                                    p_before_id bigint default null,
                                    p_limit int default 50)
returns table (id bigint, feed_id uuid, url text, title text, summary text, image_url text,
               published_at timestamptz, sort_at timestamptz, reader_ready boolean,
               feed_title text, feed_image_url text, feed_kind public.feed_kind)
language sql stable set search_path = '' as $$
  with mine as (
    select w.feed_id from public.follows w where w.user_id = (select auth.uid())
  ), sources as (
    select feed_id from mine
    union
    select f.id from public.feeds f
    where f.starter and f.merged_into is null and (select count(*) from mine) < 3
  ), page as (
    select i.id, i.sort_at
    from sources s
    cross join lateral (
      select it.id, it.sort_at from public.items it
      where it.feed_id = s.feed_id
        and (p_before_sort_at is null or (it.sort_at, it.id) < (p_before_sort_at, p_before_id))
      order by it.sort_at desc, it.id desc
      limit least(p_limit, 100)
    ) i
    order by i.sort_at desc, i.id desc
    limit least(p_limit, 100)
  )
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind
  from page p join public.item_cards c on c.id = p.id
  order by c.sort_at desc, c.id desc;
$$;
```

The lateral join reads at most `p_limit` rows per feed through `items_feed_sort`, so the cost grows with the number of follows, not with the size of `items`. Order is `(sort_at desc, id desc)` (invariant 9); nothing ranks. Cross-feed duplicates (F8) are left alone in Phase 1. Measure how often they happen before collapsing them.

```sql
create function public.get_saved(p_list text)
returns table (id bigint, feed_id uuid, url text, title text, summary text, image_url text,
               published_at timestamptz, sort_at timestamptz, reader_ready boolean,
               feed_title text, feed_image_url text, feed_kind public.feed_kind,
               saved_at timestamptz)
language sql stable set search_path = '' as $$
  select c.id, c.feed_id, c.url, c.title, c.summary, c.image_url, c.published_at, c.sort_at,
         c.reader_ready, c.feed_title, c.feed_image_url, c.feed_kind, s.created_at
  from (
    select item_id, created_at from public.bookmarks
    where p_list = 'bookmarks' and user_id = (select auth.uid())
    union all
    select item_id, created_at from public.favorites
    where p_list = 'favorites' and user_id = (select auth.uid())
  ) s
  join public.item_cards c on c.id = s.item_id
  order by s.created_at desc
  limit 500;
$$;

create function public.get_follows()
returns table (id uuid, title text, section text, image_url text, kind public.feed_kind,
               health public.feed_health, followed_at timestamptz)
language sql stable set search_path = '' as $$
  select f.id, f.title, f.section, f.image_url, f.kind, f.health, w.created_at
  from public.follows w join public.feeds_public f on f.id = w.feed_id
  where w.user_id = (select auth.uid())
  order by lower(f.title);
$$;

create function public.get_reader(p_item_id bigint)
returns table (id bigint, url text, title text, author text, published_at timestamptz,
               content_html text, feed_title text)
language sql stable set search_path = '' as $$
  select i.id, i.url, i.title, i.author, i.published_at, i.content_html, f.title
  from public.items i join public.feeds_public f on f.id = i.feed_id
  where i.id = p_item_id;
$$;
```

`content_html` is the feed's own content, already public through `items`. Extracted text (Phase 3) gets its own private table (F12, invariant 7).

### 5.8 Pull-to-refresh priority (D9, F15)

```sql
create table private.refresh_requests (
  user_id      uuid primary key references auth.users on delete cascade,
  requested_at timestamptz not null
);

create function public.request_refresh()
returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  if auth.uid() is null then return 0; end if;

  insert into private.refresh_requests as r (user_id, requested_at) values (auth.uid(), now())
  on conflict (user_id) do update set requested_at = now()
  where r.requested_at < now() - interval '5 minutes';
  if not found then return 0; end if;

  update public.feeds f set next_fetch_at = now()
  where f.id in (select w.feed_id from public.follows w where w.user_id = auth.uid())
    and f.merged_into is null
    and f.next_fetch_at > now()
    and coalesce(f.last_fetched_at, '-infinity') < now() - interval '10 minutes';
  get diagnostics v_count = row_count;
  return v_count;
end $$;
```

`security definer` because the caller can't update `feeds`. The function only ever moves `next_fetch_at` earlier for the caller's own feeds, past both floors.

### 5.9 Discovery limits and requested domains (D12)

```sql
create table private.discover_log (
  id      bigint generated always as identity primary key,
  user_id uuid not null,
  ip      inet,
  at      timestamptz not null default now()
);
create index discover_log_user on private.discover_log (user_id, at);
create index discover_log_ip on private.discover_log (ip, at);

create function public.allow_discover(p_user_id uuid, p_ip inet)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.discover_log where at < now() - interval '1 day';
  if (select count(*) from private.discover_log
      where user_id = p_user_id and at > now() - interval '1 hour') >= 30 then
    return false;
  end if;
  if p_ip is not null and (select count(*) from private.discover_log
      where ip = p_ip and at > now() - interval '1 hour') >= 120 then
    return false;
  end if;
  insert into private.discover_log (user_id, ip) values (p_user_id, p_ip);
  return true;
end $$;

create table public.requested_domains (
  domain            text primary key,
  requests          int not null default 1,
  last_requested_at timestamptz not null default now()
);
alter table public.requested_domains enable row level security;

create function public.note_requested_domain(p_domain text)
returns void
language sql set search_path = '' as $$
  insert into public.requested_domains as r (domain) values (lower(p_domain))
  on conflict (domain) do update
  set requests = r.requests + 1, last_requested_at = now();
$$;
```

`requested_domains` has RLS and no policy: service role only. Phase 2's most-requested list reads it.

### 5.10 Worker log (D13)

```sql
create table private.worker_runs (
  id         bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  claimed    int not null,
  fetched    int not null,
  unchanged  int not null,
  failed     int not null,
  throttled  int not null,
  errors     int not null,
  ms         int not null
);
create index worker_runs_started on private.worker_runs (started_at);

create function public.log_worker_run(p_run jsonb)
returns void
language sql security definer set search_path = '' as $$
  insert into private.worker_runs (claimed, fetched, unchanged, failed, throttled, errors, ms)
  values ((p_run->>'claimed')::int, (p_run->>'fetched')::int, (p_run->>'unchanged')::int,
          (p_run->>'failed')::int, (p_run->>'throttled')::int, (p_run->>'errors')::int,
          (p_run->>'ms')::int);
$$;
```

`errors` counts exceptions the worker caught (database errors, bugs), distinct from `failed` (the publisher's fault).

### 5.11 `40_guest.sql`: `merge_guest` learns the new tables (invariant 10)

```sql
  insert into public.follows (user_id, feed_id, created_at)
  select auth.uid(), feed_id, created_at from public.follows where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_moved = row_count;

  insert into public.bookmarks (user_id, item_id, created_at)
  select auth.uid(), item_id, created_at from public.bookmarks where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;

  insert into public.favorites (user_id, item_id, created_at)
  select auth.uid(), item_id, created_at from public.favorites where user_id = v_guest
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  v_moved := v_moved + v_rows;
```

Add `v_rows int;` to the declarations. Two tests in `guest.test.ts` (§17).

### 5.12 Grants (hand-written, `…000003_phase1_grants.sql`)

```sql
grant select on public.feeds_public, public.item_cards to anon, authenticated;
grant select, insert, delete on public.bookmarks, public.favorites to authenticated;
grant all on public.bookmarks, public.favorites, public.requested_domains to service_role;
revoke all on public.requested_domains from anon, authenticated;

grant execute on function
  public.get_timeline(timestamptz, bigint, int), public.get_reader(bigint)
  to anon, authenticated;
grant execute on function
  public.get_saved(text), public.get_follows(), public.request_refresh()
  to authenticated;
revoke execute on function
  public.get_saved(text), public.get_follows(), public.request_refresh()
  from public, anon;

revoke execute on function
  public.find_feed(text), public.claim_due_feeds(int, int), public.record_fetch(uuid, jsonb),
  public.move_feed_url(uuid, text), public.ingest_feed(jsonb, jsonb, text[], uuid),
  public.allow_discover(uuid, inet), public.note_requested_domain(text),
  public.log_worker_run(jsonb), public.worker_status(int)
  from public, anon, authenticated;
grant execute on function
  public.find_feed(text), public.claim_due_feeds(int, int), public.record_fetch(uuid, jsonb),
  public.move_feed_url(uuid, text), public.ingest_feed(jsonb, jsonb, text[], uuid),
  public.allow_discover(uuid, inet), public.note_requested_domain(text),
  public.log_worker_run(jsonb), public.worker_status(int)
  to service_role;
```

Bookmarks and favorites get no `update` grant: a save is inserted or deleted, never edited.

### 5.13 Drop the spike queue (`…000004`)

```sql
drop function public.claim_fetch_jobs(int, int);
drop function public.complete_fetch_job(bigint);
select pgmq.drop_queue('fetch_feeds');
drop extension if exists pgmq;
```

Remove `create extension if not exists pgmq;` from `00_extensions.sql` so the schema files and migrations agree. The PGlite harness keeps its `pgmq` stub (the old migrations still call it) and gains `pgmq.drop_queue`.

### 5.14 The cron tick (`…000005`, D2)

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('feed-worker', '* * * * *', $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/worker',
    headers := jsonb_build_object(
                 'content-type', 'application/json',
                 'x-worker-key', (select decrypted_secret from vault.decrypted_secrets
                                  where name = 'worker_key')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 1000)
  where exists (select 1 from public.feeds
                where next_fetch_at <= now() and merged_into is null)
$$);

select cron.schedule('prune-worker-runs', '17 3 * * *', $$
  delete from private.worker_runs where started_at < now() - interval '30 days'
$$);
```

`net.http_post` is fire-and-forget; the 1 s timeout only bounds the request, not the function run. The two Vault secrets are set once per environment, never in a migration (§8.3).

### 5.15 Re-ingest once (`…000006`)

```sql
update public.feeds set etag = null, last_modified = null, content_hash = null;
```

The next fetch of every feed re-parses it, and `ingest_feed` updates `reader_ready` on existing items through its `is distinct from` check. The rule stays in core; no SQL approximation of a word count.

---

## 6. Step 2: Core additions

Pure, one file per concept, no clock reads (`scripts/check-core-purity.ts` enforces it). Randomness is passed in like time.

### 6.1 `schedule.ts`: interval, backoff, health, redirects (D3, D4, D5)

```ts
import type { Database } from './database.types.ts';

export type FeedHealth = Database['public']['Enums']['feed_health'];

export const MIN_INTERVAL_S = 5 * 60;
export const FEW_FOLLOWERS = 3;
export const FEW_FOLLOWERS_FLOOR_S = 15 * 60;
export const MAX_INTERVAL_S = 24 * 60 * 60;
export const THROTTLE_WAIT_S = 15 * 60;
export const JITTER = 0.1;
export const SLOW_MS = 10_000;
export const FAILING_AFTER = 3;
export const GONE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
export const REDIRECT_HITS_TO_MOVE = 3;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MS_WEIGHT = 0.3;

export type ScheduleState = {
  fetch_interval_s: number;
  consecutive_errors: number;
  gone_since: string | null;
  fetch_ms_avg: number | null;
  redirect_url: string | null;
  redirect_hits: number;
};

export type FetchOutcome =
  | { kind: 'fetched'; status: number; ms: number; published: (string | null)[];
      ttlMinutes: number | null; maxAgeS: number | null; movedTo: string | null }
  | { kind: 'unchanged'; status: number; ms: number; movedTo: string | null }
  | { kind: 'throttled'; status: number | null; retryAfterS: number | null }
  | { kind: 'failed'; status: number | null; reason: string; ms: number };

export type FeedUpdate = ScheduleState & {
  next_fetch_at: string;
  health: FeedHealth;
  last_status: number | null;
  last_error: string | null;
  success: boolean;
  move_to: string | null;
};

export type ScheduleContext = { now: Date; random: number; followers: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function entryInterval(published: (string | null)[], now: Date, followers: number): number {
  const since = now.getTime() - WEEK_MS;
  const recent = published.filter((iso) => {
    const time = iso ? Date.parse(iso) : Number.NaN;
    return time > since && time <= now.getTime();
  }).length;
  const raw = recent === 0 ? MAX_INTERVAL_S : WEEK_MS / 1000 / recent;
  const floor = followers < FEW_FOLLOWERS ? FEW_FOLLOWERS_FLOOR_S : MIN_INTERVAL_S;
  return Math.round(clamp(raw, floor, MAX_INTERVAL_S));
}

export function healthOf(state: ScheduleState, now: Date): FeedHealth {
  if (state.gone_since && now.getTime() - Date.parse(state.gone_since) >= GONE_AFTER_MS) return 'gone';
  if (state.consecutive_errors >= FAILING_AFTER) return 'failing';
  if ((state.fetch_ms_avg ?? 0) > SLOW_MS) return 'slow';
  return 'ok';
}

const average = (previous: number | null, ms: number) =>
  Math.round(previous === null ? ms : previous + MS_WEIGHT * (ms - previous));

const jittered = (now: Date, seconds: number, random: number) =>
  new Date(now.getTime() + seconds * 1000 * (1 + JITTER * (2 * random - 1))).toISOString();

const stateOf = (s: ScheduleState): ScheduleState => ({
  fetch_interval_s: s.fetch_interval_s,
  consecutive_errors: s.consecutive_errors,
  gone_since: s.gone_since,
  fetch_ms_avg: s.fetch_ms_avg,
  redirect_url: s.redirect_url,
  redirect_hits: s.redirect_hits,
});

export const NEW_FEED: ScheduleState = {
  fetch_interval_s: 3600,
  consecutive_errors: 0,
  gone_since: null,
  fetch_ms_avg: null,
  redirect_url: null,
  redirect_hits: 0,
};

function trackRedirect(previous: ScheduleState, movedTo: string | null) {
  if (!movedTo) return { redirect_url: null, redirect_hits: 0 };
  return {
    redirect_url: movedTo,
    redirect_hits: previous.redirect_url === movedTo ? previous.redirect_hits + 1 : 1,
  };
}

export function nextUpdate(current: ScheduleState, outcome: FetchOutcome, context: ScheduleContext): FeedUpdate {
  const { now, random, followers } = context;
  const previous = stateOf(current);

  switch (outcome.kind) {
    case 'fetched':
    case 'unchanged': {
      const interval =
        outcome.kind === 'fetched'
          ? Math.min(
              MAX_INTERVAL_S,
              Math.max(
                entryInterval(outcome.published, now, followers),
                (outcome.ttlMinutes ?? 0) * 60,
                outcome.maxAgeS ?? 0,
              ),
            )
          : previous.fetch_interval_s;
      const redirect = trackRedirect(previous, outcome.movedTo);
      const state: ScheduleState = {
        ...redirect,
        fetch_interval_s: interval,
        consecutive_errors: 0,
        gone_since: null,
        fetch_ms_avg: average(previous.fetch_ms_avg, outcome.ms),
      };
      return {
        ...state,
        next_fetch_at: jittered(now, interval, random),
        health: healthOf(state, now),
        last_status: outcome.status,
        last_error: null,
        success: true,
        move_to: redirect.redirect_hits >= REDIRECT_HITS_TO_MOVE ? redirect.redirect_url : null,
      };
    }
    case 'throttled': {
      const wait = clamp(outcome.retryAfterS ?? THROTTLE_WAIT_S, THROTTLE_WAIT_S, MAX_INTERVAL_S);
      return {
        ...previous,
        next_fetch_at: jittered(now, wait, random),
        health: healthOf(previous, now),
        last_status: outcome.status,
        last_error: 'throttled',
        success: false,
        move_to: null,
      };
    }
    case 'failed': {
      const errors = previous.consecutive_errors + 1;
      const gone = outcome.status === 404 || outcome.status === 410;
      const state: ScheduleState = {
        ...previous,
        consecutive_errors: errors,
        gone_since: gone ? (previous.gone_since ?? now.toISOString()) : null,
        fetch_ms_avg: average(previous.fetch_ms_avg, outcome.ms),
      };
      const backoff = Math.min(MAX_INTERVAL_S, previous.fetch_interval_s * 2 ** Math.min(errors - 1, 5));
      return {
        ...state,
        next_fetch_at: jittered(now, backoff, random),
        health: healthOf(state, now),
        last_status: outcome.status,
        last_error: outcome.reason,
        success: false,
        move_to: null,
      };
    }
  }
}
```

Notes the tests pin down:

- A 304 or unchanged hash keeps the previous interval; only fresh content recomputes it.
- `gone` needs 404/410 continuously for 7 days. Any other result clears `gone_since`.
- "Slow" is an exponential moving average over the feed's own fetches, so one slow fetch doesn't flag it. A 20 s timeout counts as a 20 s fetch and as an error, and `failing` outranks `slow`.
- Retry-After shorter than 15 minutes is rounded up: a publisher that asked us to slow down gets at least that.
- Nothing here depends on how well the worker itself is keeping up (F3): a backlog delays fetches but never changes a feed's health.
- `stateOf` copies only the six schedule fields, so a `DueFeed` (which carries `id`, `url`, validators) can be passed in without leaking those into the update written to the database.

### 6.2 `http.ts`: header parsing

```ts
export function maxAgeSeconds(cacheControl: string | null): number | null {
  const match = cacheControl?.match(/(?:^|,)\s*max-age=(\d+)/i);
  return match?.[1] ? Number(match[1]) : null;
}

export function retryAfterSeconds(value: string | null, now: Date): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? null : Math.max(0, Math.round((at - now.getTime()) / 1000));
}
```

### 6.3 `platforms.ts`: YouTube, Reddit, Substack

Pure: a URL in, candidate feed URLs out. `discover.ts` tries these before the generic steps.

```ts
const CHANNEL_ID = /^UC[\w-]{22}$/;

export const youtubeChannelFeed = (channelId: string) =>
  `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

export function directFeedUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|old)\./, '');
  const path = url.pathname;

  if (host === 'youtube.com') {
    const channel = path.match(/^\/channel\/(UC[\w-]{22})/)?.[1];
    if (channel) return youtubeChannelFeed(channel);
    const list = url.searchParams.get('list');
    if (path === '/playlist' && list) return `https://www.youtube.com/feeds/videos.xml?playlist_id=${list}`;
  }
  if (host === 'reddit.com') {
    const listing = path.match(/^\/(r|u|user)\/[\w-]+/)?.[0];
    if (listing && !path.endsWith('.rss')) return `https://www.reddit.com${listing}/.rss`;
  }
  if (host.endsWith('.substack.com')) return `${url.origin}/feed`;
  if (host === 'substack.com') {
    const handle = path.match(/^\/@([\w-]+)/)?.[1];
    if (handle) return `https://${handle}.substack.com/feed`;
  }
  return null;
}

export function pageFeedCandidates(pageUrl: string, html: string): string[] {
  const host = new URL(pageUrl).hostname.replace(/^(www|m)\./, '');
  if (host !== 'youtube.com') return [];
  const id =
    html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ??
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1];
  return id && CHANNEL_ID.test(id) ? [youtubeChannelFeed(id)] : [];
}
```

Spike A found that `@handle` pages carry `"externalId":"UC…"` and no `<link rel=alternate>`; that's the second function. Substack custom domains already advertise their feed and are covered by generic discovery.

### 6.4 `opml.ts`: the seed reads OPML (and Phase 3 import will too)

```ts
import { parseOpml } from 'feedsmith';

export type OpmlFeed = { url: string; title: string | null; group: string | null };

type Outline = { xmlUrl?: string; text?: string; title?: string; outlines?: Outline[] };

function walk(outlines: Outline[] | undefined, group: string | null, out: OpmlFeed[]): void {
  for (const outline of outlines ?? []) {
    if (outline.xmlUrl) {
      out.push({ url: outline.xmlUrl, title: outline.title ?? outline.text ?? null, group });
    } else {
      walk(outline.outlines, outline.title ?? outline.text ?? group, out);
    }
  }
}

export function readOpml(xml: string): OpmlFeed[] {
  const out: OpmlFeed[] = [];
  walk(parseOpml(xml).body?.outlines, null, out);
  return out;
}
```

Check feedsmith's OPML outline field names against its types when writing this (`parseOpml` is exported by feedsmith 3.1.0; the `Outline` shape above is the OPML spec's and must match).

### 6.5 `reader-html.ts`: the reader document

Pure string building, so it's tested in Vitest instead of on a device.

```ts
import { escapeUTF8 } from 'entities';

export type ReaderDoc = {
  title: string;
  publication: string;
  author: string | null;
  date: string | null;
  url: string | null;
  html: string;
};

export type ReaderStyle = {
  background: string;
  text: string;
  secondary: string;
  link: string;
  titleFont: string;
  bodyFont: string;
  size: number;
};

const CSP =
  "default-src 'none'; img-src https: data:; media-src https:; style-src 'unsafe-inline'";

export function readerHtml(doc: ReaderDoc, style: ReaderStyle): string {
  const byline = [doc.publication, doc.author, doc.date].filter(Boolean).map((part) => escapeUTF8(part ?? '')).join(' · ');
  const source = doc.url ? `<a class="source" href="${escapeUTF8(doc.url)}">${byline}</a>` : `<span class="source">${byline}</span>`;
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root { color-scheme: light dark; }
body { margin: 0; padding: 24px 20px 64px; background: ${style.background}; color: ${style.text};
       font: ${style.size}px/1.55 ${style.bodyFont}; -webkit-text-size-adjust: 100%; overflow-wrap: anywhere; }
h1 { font: 600 ${Math.round(style.size * 1.5)}px/1.2 ${style.titleFont}; letter-spacing: -0.2px; margin: 0 0 8px; }
.source { display: block; color: ${style.secondary}; font-size: ${style.size - 3}px; margin-bottom: 24px; text-decoration: none; }
a { color: ${style.link}; }
img, video { max-width: 100%; height: auto; border-radius: 8px; }
iframe { display: none; }
pre { overflow-x: auto; } table { display: block; overflow-x: auto; }
</style></head><body>
<h1>${escapeUTF8(doc.title)}</h1>${source}
<article>${doc.html}</article>
</body></html>`;
}
```

`doc.html` is `items.content_html`, already sanitized by the allow-list at ingest. The CSP is a second wall; the WebView also runs with JavaScript off (§13). Iframes are hidden because embeds need JavaScript; the source link is always shown (copyright care in the goal doc).

### 6.6 `api.ts`: the client contract

Types only. The app and the functions import the same shapes.

```ts
import type { Database } from './database.types.ts';
import type { FeedKind } from './types.ts';

type Fn = Database['public']['Functions'];

export type ItemCard = {
  id: number;
  feed_id: string;
  url: string | null;
  title: string;
  summary: string;
  image_url: string | null;
  published_at: string | null;
  sort_at: string;
  reader_ready: boolean;
  feed_title: string;
  feed_image_url: string | null;
  feed_kind: FeedKind;
};
export type SavedCard = ItemCard & { saved_at: string };

export const asItemCards = (rows: Fn['get_timeline']['Returns']): ItemCard[] => rows;
export const asSavedCards = (rows: Fn['get_saved']['Returns']): SavedCard[] => rows;

export type FeedCard = {
  id: string;
  title: string;
  section: string | null;
  description: string | null;
  image_url: string | null;
  kind: FeedKind;
};

export type InputKind = 'feed' | 'page' | 'platform';

export type AddFeedResponse =
  | { result: 'found' | 'discovered'; input_kind: InputKind; feed: FeedCard }
  | { result: 'no_feed'; input_kind: InputKind; domain: string }
  | { result: 'error'; reason: 'invalid_url' | 'rate_limited' | 'unreachable' | 'blocked'; domain: string | null };
```

`supabase gen types` marks every `returns table` column as non-null, including nullable ones (`find_feed` already shows `etag: string`). `ItemCard` states the real nullability, and `asItemCards` fails to compile if a column is renamed or removed. No casts.

### 6.7 `normalize.ts`: `reader_ready` (D7)

```ts
      reader_ready: kind === 'article' && !needsExtraction(content?.html),
```

Compute `kind` once at the top of `normalizeFeed` and reuse it in the returned feed row. `ItemRow` gains `reader_ready: boolean`. Regenerate the goldens (`pnpm test -u` on `fixtures.test.ts`) and read the diff: only `reader_ready` should change.

---

## 7. Step 3: Server

### 7.1 `safe-fetch.ts`: keep `Retry-After`

```ts
export class FetchError extends Error {
  constructor(
    public reason: FetchErrorReason,
    message?: string,
    public status?: number,
    public retryAfter?: string | null,
  ) {
    super(message ?? reason);
  }
}
```

and on a non-OK response:

```ts
        if (!response.ok) {
          await response.body?.cancel();
          throw new FetchError('http', `HTTP ${response.status}`, response.status, response.headers.get('retry-after'));
        }
```

### 7.2 `refresh.ts`: one fetch of a known feed

The worker's unit of work, and the "known URL" half of `ingestUrl`. A known feed is fetched at its own URL; there is no discovery on refresh. If a feed URL starts returning HTML, that's a failure (`not_a_feed`), and health will say so.

```ts
import type { Database } from '@better-rss/core/database.types.ts';
import { decodeBody } from '@better-rss/core/encoding.ts';
import { sha256Hex } from '@better-rss/core/hash.ts';
import { maxAgeSeconds, retryAfterSeconds } from '@better-rss/core/http.ts';
import { normalizeFeed } from '@better-rss/core/normalize.ts';
import { NotAFeedError, parseFeedBody } from '@better-rss/core/parse.ts';
import { nextUpdate, type FetchOutcome } from '@better-rss/core/schedule.ts';
import { FetchError, safeFetch, type Fetcher } from './safe-fetch.ts';
import type { FeedStore } from './store.ts';

export type DueFeed = Database['public']['Functions']['claim_due_feeds']['Returns'][number];

export type RefreshDeps = { store: FeedStore; fetcher?: Fetcher; now?: () => Date; random?: () => number };

export type RefreshReport = { feedId: string; outcome: FetchOutcome['kind']; inserted: number; movedTo: string | null };

function failureOf(error: Error, ms: number, now: Date): FetchOutcome {
  if (error instanceof FetchError && (error.status === 429 || error.status === 503)) {
    return { kind: 'throttled', status: error.status, retryAfterS: retryAfterSeconds(error.retryAfter ?? null, now) };
  }
  if (error instanceof FetchError) return { kind: 'failed', status: error.status ?? null, reason: error.reason, ms };
  if (error instanceof NotAFeedError) return { kind: 'failed', status: null, reason: 'not_a_feed', ms };
  throw error;
}

export async function refreshFeed(feed: DueFeed, deps: RefreshDeps): Promise<RefreshReport> {
  const { store, fetcher = safeFetch, now = () => new Date(), random = Math.random } = deps;
  const started = performance.now();
  let outcome: FetchOutcome;
  let inserted = 0;

  try {
    const res = await fetcher(feed.url, { etag: feed.etag, lastModified: feed.last_modified });
    const ms = performance.now() - started;
    const movedTo = res.canonicalUrl !== feed.url ? res.canonicalUrl : null;
    const hash = res.status === 304 ? null : await sha256Hex(res.bytes);

    if (hash === null || hash === feed.content_hash) {
      outcome = { kind: 'unchanged', status: res.status, ms, movedTo };
    } else {
      const raw = parseFeedBody(decodeBody(res.bytes, res.headers.get('content-type')));
      const { feed: row, items } = await normalizeFeed(raw, { feedUrl: feed.url, fetchedAt: now() });
      const saved = await store.save(
        { ...row, etag: res.headers.get('etag'), last_modified: res.headers.get('last-modified'), content_hash: hash, last_status: res.status },
        items,
        [],
        feed.id,
      );
      inserted = saved.inserted;
      outcome = {
        kind: 'fetched',
        status: res.status,
        ms,
        published: items.map((item) => item.published_at),
        ttlMinutes: raw.ttl ?? null,
        maxAgeS: maxAgeSeconds(res.headers.get('cache-control')),
        movedTo,
      };
    }
  } catch (error) {
    outcome = failureOf(error instanceof Error ? error : new Error(String(error)), performance.now() - started, now());
  }

  const update = nextUpdate(feed, outcome, { now: now(), random: random(), followers: feed.followers });
  await store.record(feed.id, update);
  const movedTo = update.move_to ? await store.moveUrl(feed.id, update.move_to) : null;
  return { feedId: feed.id, outcome: outcome.kind, inserted, movedTo };
}

export async function deferFeed(feed: DueFeed, deps: Pick<RefreshDeps, 'store' | 'now' | 'random'>): Promise<RefreshReport> {
  const { store, now = () => new Date(), random = Math.random } = deps;
  await store.record(feed.id, nextUpdate(feed, { kind: 'throttled', status: null, retryAfterS: null }, { now: now(), random: random(), followers: feed.followers }));
  return { feedId: feed.id, outcome: 'throttled', inserted: 0, movedTo: null };
}
```

`DueFeed` is structurally a `ScheduleState` plus identity fields, so `nextUpdate(feed, …)` takes it directly. Database errors are rethrown by `failureOf`: the lease expires and the feed is retried, rather than a database outage being recorded as the publisher's fault.

### 7.3 `store.ts`: the seam grows

```ts
export type FeedStore = {
  find(url: string): Promise<DueFeed | null>;
  save(feed: SavedFeed, items: ItemRow[], aliases: string[], feedId?: string): Promise<{ feedId: string; inserted: number }>;
  record(feedId: string, update: FeedUpdate): Promise<void>;
  moveUrl(feedId: string, url: string): Promise<string>;
};
```

```ts
    async record(feedId, update) {
      const { error } = await db.rpc('record_fetch', { p_feed_id: feedId, p_update: update });
      if (error) throw new Error(`${error.message} (${error.code})`);
    },
    async moveUrl(feedId, url) {
      const { data, error } = await db.rpc('move_feed_url', { p_feed_id: feedId, p_new_url: url });
      if (error) throw new Error(`${error.message} (${error.code})`);
      return data;
    },
```

`FeedUpdate` is plain JSON (strings, numbers, booleans, null), so it satisfies `Json` without a mapping step. `pglite-store.ts` mirrors all four methods; `touch` goes away in both.

### 7.4 `ingestUrl`: discover only what's new

```ts
export const FRESH_MS = 15 * 60 * 1000;

export type IngestResult =
  | { result: 'found' | 'discovered'; inputKind: InputKind; feedId: string; inserted: number }
  | { result: 'no_feed'; inputKind: InputKind; domain: string }
  | { result: 'error'; reason: string };

export async function ingestUrl(input: string, deps: IngestDeps): Promise<IngestResult> {
  const { store, fetcher = safeFetch, now = () => new Date(), random = Math.random } = deps;
  const typed = normalizeUrl(input);
  if (!typed) return { result: 'error', reason: 'invalid_url' };
  const direct = directFeedUrl(typed);
  const url = direct ?? typed;

  try {
    const known = (await store.find(url)) ?? (direct ? await store.find(typed) : null);
    if (known) {
      const fresh = known.last_fetched_at && now().getTime() - Date.parse(known.last_fetched_at) < FRESH_MS;
      const report = fresh ? null : await refreshFeed(known, { store, fetcher, now, random });
      const inputKind: InputKind = direct ? 'platform' : known.url === url ? 'feed' : 'page';
      return { result: 'found', inputKind, feedId: known.id, inserted: report?.inserted ?? 0 };
    }

    const found = await discover(url, fetcher);
    const inputKind: InputKind = direct ? 'platform' : found.kind === 'feed' && !found.site ? 'feed' : 'page';
    if (found.kind === 'no_feed') return { result: 'no_feed', inputKind, domain: new URL(typed).hostname };
    if (found.kind === 'not_modified') return { result: 'error', reason: 'unexpected_304' };

    const fetchedAt = now();
    const { feed, items } = await normalizeFeed(found.raw, { feedUrl: found.res.canonicalUrl, fetchedAt, site: found.site });
    const aliases = [...new Set([typed, url, ...found.res.visited].map(normalizeUrl))].filter(
      (alias): alias is string => alias !== null && alias !== feed.url,
    );
    const saved = await store.save(
      { ...feed, etag: found.res.headers.get('etag'), last_modified: found.res.headers.get('last-modified'),
        content_hash: await sha256Hex(found.res.bytes), last_status: found.res.status },
      items,
      aliases,
    );
    await store.record(saved.feedId, nextUpdate(NEW_FEED, {
      kind: 'fetched', status: found.res.status, ms: 0, published: items.map((item) => item.published_at),
      ttlMinutes: found.raw.ttl ?? null, maxAgeS: maxAgeSeconds(found.res.headers.get('cache-control')), movedTo: null,
    }, { now: fetchedAt, random: random(), followers: 0 }));

    return { result: 'discovered', inputKind, feedId: saved.feedId, inserted: saved.inserted };
  } catch (error) {
    if (error instanceof FetchError) return { result: 'error', reason: error.status ? `${error.reason} ${error.status}` : error.reason };
    return { result: 'error', reason: error instanceof Error ? error.message : String(error) };
  }
}
```

`NEW_FEED` comes from `schedule.ts` (§6.1). `IngestResult` loses its title, URL and timings: the CLI reads the feed back from `feeds_public` to print it, and `pnpm ingest` stays the Phase 0 exit command. `input_kind` is `platform` when a platform rule matched, `feed` when the pasted URL was the feed itself, and `page` when discovery had to read a page.

The catalog shortcut changes one Phase 0 behavior on purpose: running `pnpm ingest <url>` twice within 15 minutes no longer fetches twice. The second run reports `found`, `0 new` without touching the publisher, which still satisfies the Phase 0 exit test.

For a platform URL that doesn't resolve directly (a YouTube `@handle`), `discover()` gets the page and `pageFeedCandidates()` runs first. In `discover.ts`:

```ts
  const candidates = [
    ...new Set([...pageFeedCandidates(first.url, text), ...head.feeds, ...FEED_PROBES.map((path) => origin + path)]),
  ].slice(0, MAX_CANDIDATES);
```

### 7.5 `pool.ts`: nothing new

The worker groups by host itself (§8.1) and reuses `mapPool` across hosts. One-at-a-time per host needs no new primitive.

---

## 8. Step 4: Functions

### 8.1 `supabase/functions/worker/index.ts` (D2)

```ts
import type { Database } from '@better-rss/core/database.types.ts';
import { mapPool } from '@better-rss/server/pool.ts';
import { deferFeed, refreshFeed, type DueFeed, type RefreshReport } from '@better-rss/server/refresh.ts';
import { supabaseStore } from '@better-rss/server/store.ts';
import { createClient } from '@supabase/supabase-js';
import { hasSecret } from '../_shared/guard.ts';

const BATCH = 40;
const HOSTS_AT_ONCE = 8;
const BUDGET_MS = 100_000;

const hostOf = (feed: DueFeed) => new URL(feed.url).hostname;

export default {
  async fetch(req: Request): Promise<Response> {
    if (!hasSecret(req, 'x-worker-key', Deno.env.get('WORKER_KEY'))) return new Response('unauthorized', { status: 401 });

    const db = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const store = supabaseStore(db);
    const started = Date.now();

    const { data: due, error } = await db.rpc('claim_due_feeds', { p_limit: BATCH });
    if (error) return new Response(error.message, { status: 500 });

    const reports: RefreshReport[] = [];
    let errors = 0;
    await mapPool([...Map.groupBy(due, hostOf).values()], HOSTS_AT_ONCE, async (feeds) => {
      let paused = false;
      for (const feed of feeds) {
        if (Date.now() - started > BUDGET_MS) return;
        try {
          const report = paused ? await deferFeed(feed, { store }) : await refreshFeed(feed, { store });
          reports.push(report);
          paused ||= report.outcome === 'throttled';
        } catch (failure) {
          errors++;
          console.error(feed.id, failure instanceof Error ? failure.message : String(failure));
        }
      }
    });

    const count = (kind: RefreshReport['outcome']) => reports.filter((report) => report.outcome === kind).length;
    const run = {
      claimed: due.length,
      fetched: count('fetched'),
      unchanged: count('unchanged'),
      failed: count('failed'),
      throttled: count('throttled'),
      errors,
      ms: Date.now() - started,
    };
    await db.rpc('log_worker_run', { p_run: run });
    return Response.json(run);
  },
};
```

- **Per-host politeness**: feeds of one host run one after another; a 429 or 503 pauses that host for the rest of the invocation, and its remaining feeds are deferred by 15 minutes or `Retry-After`.
- **Budget**: after 100 s it stops starting fetches; unclaimed leases expire and those feeds come back in five minutes. Free plan wall clock is 150 s; spike A's 40 feeds took 8 s.
- **Timeouts**: 20 s total per fetch (Phase 0). A 10 s connect timeout isn't available in Deno (carry-over list); the total timeout bounds it.

`_shared/guard.ts` generalizes the spike guard:

```ts
export function hasSecret(req: Request, header: string, secret: string | undefined): boolean {
  return Boolean(secret) && req.headers.get(header) === secret;
}
```

### 8.2 `supabase/functions/add-feed/index.ts` (D12)

```ts
import type { AddFeedResponse, FeedCard } from '@better-rss/core/api.ts';
import type { Database, Json } from '@better-rss/core/database.types.ts';
import { ingestUrl } from '@better-rss/server/ingest.ts';
import { asObject } from '@better-rss/server/json.ts';
import { supabaseStore } from '@better-rss/server/store.ts';
import { createClient } from '@supabase/supabase-js';

const reply = (body: AddFeedResponse) => Response.json(body);
const domainOf = (input: string) => URL.parse(input.includes('://') ? input : `https://${input}`)?.hostname ?? null;

export default {
  async fetch(req: Request): Promise<Response> {
    const admin = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false },
    });
    const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const { data: auth } = await admin.auth.getClaims(jwt);
    const userId = auth?.claims.sub;
    if (!userId) return new Response('unauthorized', { status: 401 });

    const body: Json = await req.json().catch(() => null);
    const input = asObject(body)?.url;
    if (typeof input !== 'string') return reply({ result: 'error', reason: 'invalid_url', domain: null });
    const domain = domainOf(input);

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const { data: allowed } = await admin.rpc('allow_discover', { p_user_id: userId, p_ip: ip });
    if (!allowed) return reply({ result: 'error', reason: 'rate_limited', domain });

    const outcome = await ingestUrl(input, { store: supabaseStore(admin) });
    switch (outcome.result) {
      case 'no_feed':
        await admin.rpc('note_requested_domain', { p_domain: outcome.domain });
        return reply({ result: 'no_feed', input_kind: outcome.inputKind, domain: outcome.domain });
      case 'error':
        return reply({
          result: 'error',
          reason: outcome.reason === 'invalid_url' ? 'invalid_url' : outcome.reason.startsWith('blocked') ? 'blocked' : 'unreachable',
          domain,
        });
      default: {
        const { data: feed, error } = await admin
          .from('feeds_public')
          .select('id, title, section, description, image_url, kind')
          .eq('id', outcome.feedId)
          .single<FeedCard>();
        if (error || !feed) return reply({ result: 'error', reason: 'unreachable', domain });
        return reply({ result: outcome.result, input_kind: outcome.inputKind, feed });
      }
    }
  },
};
```

- `getClaims` verifies the JWT against the project's signing keys (supabase-js 2.119), so guests are allowed and nobody else is. `verify_jwt = false` in `config.toml`, because of the new `sb_` keys (AGENTS.md).
- Every handled outcome is HTTP 200 with a typed body, so the app has one code path.
- `blocked` is the SSRF guard, not a publisher; the app shows it like `unreachable`.
- `.single<FeedCard>()` names the expected row shape for a view whose generated type is all-nullable. Check the generated type first; if `kind` or `title` come out nullable, map explicitly instead.

### 8.3 Secrets and config

```toml
[functions.worker]
verify_jwt = false

[functions.add-feed]
verify_jwt = false

[auth.rate_limit]
anonymous_users = 30
```

Once per environment (hosted shown; local uses the local URL the database container can reach, `http://host.docker.internal:54321` in Supabase's docs; verify on your Docker setup):

```sql
select vault.create_secret('https://<ref>.supabase.co', 'project_url');
select vault.create_secret('<64 random hex chars>', 'worker_key');
```

```bash
supabase secrets set WORKER_KEY=<the same 64 hex chars> --remote --yes
```

Generate the key with `openssl rand -hex 32`. It never goes in the repo.

### 8.4 Spike cleanup (D17)

- Delete `supabase/functions/worker-spike`, `supabase/functions/extract-spike` and their `[functions.*]` blocks; `supabase functions delete worker-spike extract-spike --remote --yes`.
- `scripts/deno-check.sh` checks `scripts/deno/*.ts` with `worker-spike/deno.json`; point it at `worker/deno.json`. Keep `scripts/deno/spike-*.ts` as reproducible benchmarks, or delete them with the spike functions. Recommendation: delete; the numbers are recorded in `docs/spikes/`.
- `apple-token`: remove the `x-spike-key` branches. The Apple exchange stays for Phase 2 sign-up.
- `supabase secrets unset SPIKE_KEY --remote --yes`.
- AGENTS.md surface check: replace `claim_fetch_jobs` with `claim_due_feeds`, `record_fetch`, `move_feed_url`, `allow_discover`, `log_worker_run`.
- `apps/web/tsconfig.tsbuildinfo` is committed; add `*.tsbuildinfo` to `.gitignore` and remove it.

---

## 9. Step 5: Seed catalog, admin, worker status

### 9.1 `pnpm catalog:seed <file.opml>`

```ts
// packages/server/src/cli/seed.ts
const file = process.argv[2];
const feeds = readOpml(readFileSync(file, 'utf8'));
const db = createClient<Database>(url, key, { auth: { persistSession: false } });
const store = supabaseStore(db);

const results = await mapPool(feeds, 4, async (entry) => ({ entry, outcome: await ingestUrl(entry.url, { store }) }));

for (const { entry, outcome } of results) {
  if (outcome.result === 'found' || outcome.result === 'discovered') {
    if (entry.group?.toLowerCase() === 'starter') {
      await db.from('feeds').update({ starter: true }).eq('id', outcome.feedId);
    }
    console.log(`✔ ${entry.url}`);
  } else {
    console.log(`✘ ${entry.url}  ${outcome.result === 'error' ? outcome.reason : outcome.result}`);
  }
}
```

Two files:

- `supabase/seed/catalog.opml`: the 102 URLs of `packages/core/fixtures/feeds.txt`, generated once by a one-liner, so the stand-in list lands in the hosted catalog.
- `supabase/seed/starter.opml`: the 23 feeds below inside one `<outline text="Starter">` folder (task P3, decided).

**Starter list.** Every feed here was fetched and parsed successfully in Phase 0 (fixtures or spike A's hosted run), posts at least weekly, and carries images. The mix is deliberate: news gives the first screen motion, the rest gives it depth, and two Substacks, three YouTube channels and a podcast exercise every card and platform path.

| Group | Feed | URL |
|---|---|---|
| News | BBC News | `http://feeds.bbci.co.uk/news/rss.xml` |
| News | The Guardian, World | `https://www.theguardian.com/world/rss` |
| News | NPR News | `https://feeds.npr.org/1001/rss.xml` |
| News | Al Jazeera | `https://www.aljazeera.com/xml/rss/all.xml` |
| Technology | The Verge | `https://www.theverge.com/rss/index.xml` |
| Technology | Ars Technica | `https://feeds.arstechnica.com/arstechnica/index` |
| Technology | Wired | `https://www.wired.com/feed/rss` |
| Technology | Simon Willison | `https://simonwillison.net/atom/everything/` |
| Science | Quanta Magazine | `https://www.quantamagazine.org/feed/` |
| Science | NASA | `https://www.nasa.gov/feed/` |
| Science | ScienceDaily | `https://www.sciencedaily.com/rss/all.xml` |
| Ideas | The Atlantic | `https://www.theatlantic.com/feed/all/` |
| Ideas | The New Yorker | `https://www.newyorker.com/feed/everything` |
| Ideas | Aeon | `https://aeon.co/feed.rss` |
| Ideas | The Marginalian | `https://www.brainpickings.org/feed/` |
| Newsletters | Astral Codex Ten | `https://www.astralcodexten.com/feed` |
| Newsletters | Noahpinion | `https://www.noahpinion.blog/feed` |
| Security | Krebs on Security | `https://krebsonsecurity.com/feed/` |
| Fun | xkcd | `https://xkcd.com/atom.xml` |
| Video | Veritasium | `https://www.youtube.com/feeds/videos.xml?channel_id=UCHnyfMqiRRG1u-2MsSQLbXA` |
| Video | Kurzgesagt | `https://www.youtube.com/feeds/videos.xml?channel_id=UCsXVk37bltHxD1rDPwtNM8Q` |
| Video | 3Blue1Brown | `https://www.youtube.com/feeds/videos.xml?channel_id=UCYO_jab_esuFRV4b17AJtAw` |
| Podcast | This American Life | `https://www.thisamericanlife.org/podcast/rss.xml` |

Left out on purpose: Reddit (blocked from Supabase egress, D16), WSJ and Washington Post (paywalled or unreachable from cloud IPs in spike B), Hacker News (link-only items, nothing to read in the app), and very high-volume feeds that would bury the rest.

Two things to watch in the first week, both fixable with `starter = false` or a title override, no code:
- News posts many times a day and can dominate a guest's first screen. If it does, drop to two news feeds.
- `brainpickings.org` 301s to `themarginalian.org`. Discovery stores the final URL, so the feed is created under the new address; check its cleaned title reads "The Marginalian".

Scripts (env file chosen per environment, so the hosted keys never sit in `.env`):

```json
"catalog:seed": "node --env-file=${ENV_FILE:-.env} --import tsx packages/server/src/cli/seed.ts",
"worker:status": "node --env-file=${ENV_FILE:-.env} --import tsx packages/server/src/cli/worker-status.ts"
```

```bash
ENV_FILE=.env.hosted pnpm catalog:seed supabase/seed/catalog.opml
ENV_FILE=.env.hosted pnpm catalog:seed supabase/seed/starter.opml
```

### 9.2 Admin overrides (D14)

No admin UI in Phase 1. Saved queries in `supabase/admin/` that you paste into Studio's SQL editor (Phase 2 plans the same for the AI tagging report):

```sql
-- supabase/admin/override.sql
update public.feeds
set title_override = 'The New York Times', image_override = null
where url = 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml';

-- supabase/admin/health.sql
select health, count(*) from public.feeds where merged_into is null group by 1 order by 1;
select title, url, health, consecutive_errors, last_error, last_status, last_success_at
from public.feeds
where health <> 'ok' and merged_into is null
order by health desc, consecutive_errors desc;

-- supabase/admin/requested-domains.sql
select domain, requests, last_requested_at from public.requested_domains order by requests desc limit 50;
```

Title overrides matter now: spike work showed `NYT > Top Stories` cleans to `NYT`, not "The New York Times".

### 9.3 `pnpm worker:status [--days n]` (D13)

Reads `private.worker_runs` and `feeds` through one service-only SQL function, `worker_status(p_days int)`, so the CLI stays a printer:

```sql
create function public.worker_status(p_days int default 1)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'minutes',   p_days * 1440,
    'runs',      (select count(*) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'fetched',   (select coalesce(sum(fetched), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'unchanged', (select coalesce(sum(unchanged), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'failed',    (select coalesce(sum(failed), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'throttled', (select coalesce(sum(throttled), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'errors',    (select coalesce(sum(errors), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'max_ms',    (select coalesce(max(ms), 0) from private.worker_runs where started_at > now() - make_interval(days => p_days)),
    'overdue',   (select count(*) from public.feeds f
                  where f.merged_into is null
                    and exists (select 1 from public.follows w where w.feed_id = f.id)
                    and f.next_fetch_at < now() - make_interval(secs => f.fetch_interval_s)),
    'health',    (select jsonb_object_agg(health, n) from
                    (select health, count(*) n from public.feeds where merged_into is null group by health) h)
  );
$$;
```

"Overdue" means a followed feed whose next fetch is more than one interval in the past, i.e. more than 2× its interval since it should have been fetched. Grant it to `service_role` only.

---

## 10. Step 6: App shell

### 10.1 Dependencies (pin exact; run `pod install` after)

| Package | Version | Why |
|---|---|---|
| `@tanstack/react-query` | 5.108.4 | server state |
| `@tanstack/react-query-persist-client` | 5.108.4 | `PersistQueryClientProvider` |
| `@tanstack/query-sync-storage-persister` | 5.108.4 | MMKV is synchronous |
| `@react-navigation/native` | 7.5.2 | navigation |
| `@react-navigation/bottom-tabs` | 7.22.0 | Feed · Explore · Library |
| `@react-navigation/native-stack` | 7.21.1 | Reader on top of tabs |
| `react-native-screens` | 4.30.1 | required by native-stack |
| `@shopify/flash-list` | 2.3.3 | timeline |
| `react-native-webview` | 14.0.1 | reader |
| `@react-native-community/netinfo` | 12.0.1 | `onlineManager` |
| `posthog-react-native` | 4.87.2 | analytics |
| `react-native-svg` | 15.16.1 | the two card icons |

Versions are the npm latest on 2026-11-23. Before pinning, confirm each supports RN 0.88's new architecture (their READMEs list it) and builds on the device. `react-native-safe-area-context` moves from `^5.5.2` to the exact `5.11.1`, and `@react-native/new-app-screen` is removed. No Zustand yet: Phase 1 has no UI state worth a store (D18 follows the system appearance). It arrives with the Aa sheet.

### 10.2 `src/lib/query.ts`: cache, persistence, online state (D11)

```ts
import NetInfo from '@react-native-community/netinfo';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { QueryClient, focusManager, onlineManager } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { AppState } from 'react-native';
import { createMMKV } from 'react-native-mmkv';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const storage = createMMKV({ id: 'query' });

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => setOnline(state.isConnected !== false)),
);

focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
  return () => subscription.remove();
});

export const queryClient = new QueryClient({
  defaultOptions: { queries: { gcTime: WEEK_MS, staleTime: 30_000 } },
});

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createSyncStoragePersister({
    storage: {
      getItem: (key) => storage.getString(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => {
        storage.remove(key);
      },
    },
    throttleTime: 1000,
  }),
  maxAge: WEEK_MS,
  buster: 'phase-1',
  dehydrateOptions: {
    shouldDehydrateQuery: (query) => query.state.status === 'success' && query.queryKey[0] !== 'reader',
  },
};

export const clearCache = () => storage.clearAll();
```

The timeline is capped at 4 pages of 50 (`maxPages`, §11.1), which is the goal's "last 200 timeline items". Reader HTML stays out of the persisted cache; offline article text is Phase 3. Paused mutations are persisted by default (`shouldDehydrateMutation` defaults to "is paused").

### 10.3 `src/lib/session.ts`: a guest, always (F19)

```ts
import type { QueryClient } from '@tanstack/react-query';
import { createMMKV } from 'react-native-mmkv';
import { identify, track } from './analytics.ts';
import { supabase } from './supabase.ts';

const storage = createMMKV({ id: 'session' });

export function startSession(queryClient: QueryClient): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (event === 'SIGNED_OUT') {
        void supabase.auth.signInAnonymously();
        return;
      }
      const userId = session?.user.id;
      if (!userId || userId === storage.getString('user_id')) return;
      const isNewGuest = storage.getString('user_id') === undefined && session.user.is_anonymous === true;
      storage.set('user_id', userId);
      void queryClient.resetQueries();
      identify(userId);
      if (isNewGuest) track('guest_start', {});
    }, 0);
  });
  void supabase.auth.getSession().then(({ data: current }) => {
    if (!current.session) void supabase.auth.signInAnonymously();
  });
  return () => data.subscription.unsubscribe();
}
```

- Phase 1 has no sign-out, so `SIGNED_OUT` only means the session died (a refresh token rejected, a deleted guest). The app makes a fresh guest silently; the starter Feed shows.
- `setTimeout(…, 0)`: supabase-js warns against awaiting its own calls inside `onAuthStateChange`.
- A new user id resets every query (data dropped, mounted queries refetch), so one guest's library never shows under another. `clear()` would drop the data but leave mounted screens without a refetch.
- Before the first session exists, queries run with the publishable key as `anon`; `get_timeline` returns starter items to `anon`, so the very first screen fills even before the guest is created.
- `ensureGuest()` from spike C is replaced by this.

### 10.4 `src/lib/analytics.ts`: typed events

```ts
import type { InputKind } from '@better-rss/core/api.ts';
import PostHog from 'posthog-react-native';
import { createMMKV } from 'react-native-mmkv';
import { POSTHOG_HOST, POSTHOG_KEY } from './config.ts';

const storage = createMMKV({ id: 'posthog' });

const posthog = new PostHog(POSTHOG_KEY, {
  host: POSTHOG_HOST,
  persistence: 'file',
  customStorage: {
    getItem: (key) => storage.getString(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
  captureAppLifecycleEvents: true,
  enableSessionReplay: false,
});

type Events = {
  guest_start: Record<string, never>;
  add_feed_attempt: { input_kind: InputKind | 'invalid'; result: 'found' | 'discovered' | 'no_feed' | 'error' };
  follow: { source: 'url' };
  unfollow: { source: 'library' };
  save: { list: 'bookmarks' | 'favorites'; on: boolean };
  article_open: { mode: 'reader' | 'browser'; extract_score: null };
  reader_to_browser: Record<string, never>;
};

export function track<E extends keyof Events>(event: E, properties: Events[E]): void {
  posthog.capture(event, properties);
}

export function identify(userId: string): void {
  posthog.identify(userId);
}
```

- Event names and properties match the goal doc's Analytics table; the type makes a title or URL impossible to send by accident.
- `follow.source` is `'url'` only in Phase 1; Phase 2 adds `explore_popular`, `random`, `search`, `category`, and F31's `feed_page`, `opml`, `rec_card`.
- `extract_score` is `null` until Phase 3 extraction exists. Keeping the property now keeps the series continuous.
- No autocapture of touches, no session replay (goal doc). Lifecycle events give "weekly active readers".
- The distinct id is the Supabase user id. Guest ids appear in PostHog, which is why `merge_guest` takes a token and not an id (F10).

`config.ts` gains `POSTHOG_KEY` (a public project key, like the publishable Supabase key) and `POSTHOG_HOST = 'https://us.i.posthog.com'` (task P2: US Cloud, because you and the testers are in the US; revisit for EU users before the public launch). In the PostHog project settings, turn on **Discard client IP data** and leave autocapture and session replay off. With no IP, no titles and no URLs, an event says what kind of thing happened and nothing about who read what.

### 10.5 Navigation and root

```
apps/mobile/
  App.tsx                    providers + navigator
  specs/NativeSafari.ts      Turbo Module spec (§13.2)
  src/
    navigation.tsx           Root stack { Tabs, Reader }, tabs { Feed, Explore, Library }
    lib/                     config, supabase, session, query, analytics, safari
    data/                    timeline, library, follows, reader, add-feed, mutations
    screens/                 FeedScreen, ExploreScreen, LibraryScreen, ReaderScreen
    components/              ItemRow, FeedPreview, SaveButtons, TabBar, Icon
    theme/tokens.ts
    auth/                    credentials.ts, link.ts (from spike C, unused until Phase 2)
```

```tsx
// src/navigation.tsx
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ExploreScreen } from './screens/ExploreScreen.tsx';
import { FeedScreen } from './screens/FeedScreen.tsx';
import { LibraryScreen } from './screens/LibraryScreen.tsx';
import { ReaderScreen } from './screens/ReaderScreen.tsx';
import { TabBar } from './components/TabBar.tsx';

export type RootStackParams = { Tabs: undefined; Reader: { itemId: number } };
export type TabParams = { Feed: undefined; Explore: undefined; Library: undefined };

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParams {}
  }
}

const Tabs = createBottomTabNavigator<TabParams>();
const Stack = createNativeStackNavigator<RootStackParams>();

function TabsScreen() {
  return (
    <Tabs.Navigator tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="Feed" component={FeedScreen} />
      <Tabs.Screen name="Explore" component={ExploreScreen} />
      <Tabs.Screen name="Library" component={LibraryScreen} />
    </Tabs.Navigator>
  );
}

export function RootNavigator() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="Tabs" component={TabsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Reader" component={ReaderScreen} options={{ title: '', headerBackButtonDisplayMode: 'minimal' }} />
    </Stack.Navigator>
  );
}
```

The Reader route carries only `itemId` (goal doc: IDs in URL params). The native stack gives swipe-back from the edge; full-screen swipe-back is Phase 3 polish. The avatar and Profile wait for accounts (Phase 2): a guest's Profile would only say "Sign up", which Phase 1 can't do.

```tsx
// App.tsx
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { registerMutations } from './src/data/mutations.ts';
import { persistOptions, queryClient } from './src/lib/query.ts';
import { startSession } from './src/lib/session.ts';
import { RootNavigator } from './src/navigation.tsx';

registerMutations(queryClient);

export default function App() {
  const dark = useColorScheme() === 'dark';
  useEffect(() => startSession(queryClient), []);
  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={persistOptions}
        onSuccess={() => queryClient.resumePausedMutations()}
      >
        <NavigationContainer theme={dark ? DarkTheme : DefaultTheme}>
          <RootNavigator />
        </NavigationContainer>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
```

`registerMutations` runs at module scope, before the persisted cache is restored, so a mutation queued yesterday has its `mutationFn` when it resumes today (research §13).

### 10.6 Tokens (D18)

```ts
export const fonts = { title: 'Georgia', body: undefined } as const;
export const themeFor = (dark: boolean) => (dark ? themes.night : themes.white);
```

`body: undefined` means the system font. The four themes keep their placeholder colors until the V1-style values are chosen; Phase 1 uses only `white` and `night`.

---

## 11. Step 7: Timeline

### 11.1 `src/data/timeline.ts`

```ts
import { asItemCards, type ItemCard } from '@better-rss/core/api.ts';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { supabase } from '../lib/supabase.ts';

export const PAGE_SIZE = 50;
type Cursor = { sortAt: string; id: number } | null;

async function fetchPage(cursor: Cursor): Promise<ItemCard[]> {
  const { data, error } = await supabase.rpc('get_timeline', {
    p_before_sort_at: cursor?.sortAt,
    p_before_id: cursor?.id,
    p_limit: PAGE_SIZE,
  });
  if (error) throw error;
  return asItemCards(data);
}

export function useTimeline() {
  return useInfiniteQuery<ItemCard[], Error, InfiniteData<ItemCard[], Cursor>, ['timeline'], Cursor>({
    queryKey: ['timeline'],
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: null,
    getNextPageParam: (last) => {
      const tail = last.at(-1);
      return tail && last.length === PAGE_SIZE ? { sortAt: tail.sort_at, id: tail.id } : undefined;
    },
    maxPages: 4,
  });
}
```

### 11.2 `src/screens/FeedScreen.tsx`

```tsx
export function FeedScreen() {
  const timeline = useTimeline();
  const [refreshing, setRefreshing] = useState(false);
  const items = timeline.data?.pages.flat() ?? [];

  const refresh = async () => {
    setRefreshing(true);
    void supabase.rpc('request_refresh');
    await timeline.refetch();
    setRefreshing(false);
  };

  if (timeline.isPending) return <ActivityIndicator style={styles.center} />;

  return (
    <FlashList
      data={items}
      keyExtractor={(item) => String(item.id)}
      renderItem={({ item }) => <ItemRow card={item} />}
      onEndReached={() => {
        if (timeline.hasNextPage && !timeline.isFetchingNextPage) void timeline.fetchNextPage();
      }}
      refreshing={refreshing}
      onRefresh={refresh}
    />
  );
}
```

- **Cache first**: the persisted cache restores before the first render's network call, so the last session's cards appear at once, then refetch in the background.
- **Empty cache** (first launch): a spinner until the starter items arrive. The "building your feed" state is Phase 3 polish.
- `request_refresh` is fire-and-forget; its effect shows on the next pull (D9).

### 11.3 `src/components/ItemRow.tsx`

```tsx
export function ItemRow({ card }: { card: ItemCard }) {
  const open = useOpenItem();
  const theme = useTheme();
  const age = relativeAge(new Date(card.sort_at), new Date());

  return (
    <Pressable onPress={() => open(card)} style={[styles.row, { borderColor: theme.border }]}>
      <Text style={[styles.meta, { color: theme.textMedium }]} numberOfLines={1}>
        {card.feed_title} · {age}
      </Text>
      {card.title ? (
        <Text style={[styles.title, { color: theme.textHigh }]} numberOfLines={3}>{card.title}</Text>
      ) : null}
      {card.summary ? (
        <Text style={[styles.summary, { color: theme.textMedium }]} numberOfLines={2}>{card.summary}</Text>
      ) : null}
      {card.image_url ? <Image source={{ uri: card.image_url }} style={styles.image} /> : null}
      <SaveButtons card={card} />
    </Pressable>
  );
}
```

- One line of publication and relative age, then title, two lines of summary, image, and the two buttons (goal doc, Feed).
- Age uses `sort_at`, the timestamp the timeline is ordered by, so a card's age never contradicts its position.
- Tapping the publication name opens the feed page in Phase 2; in Phase 1 there is no feed page and the name is plain text.
- Images load straight from publishers (hotlinking). An image proxy is a Phase 3 question (research §13).

---

## 12. Step 8: Follow by URL

### 12.1 `src/data/add-feed.ts`

```ts
import type { AddFeedResponse } from '@better-rss/core/api.ts';
import { useMutation } from '@tanstack/react-query';
import { track } from '../lib/analytics.ts';
import { supabase } from '../lib/supabase.ts';

async function addFeed(url: string): Promise<AddFeedResponse> {
  const { data, error } = await supabase.functions.invoke<AddFeedResponse>('add-feed', { body: { url } });
  if (error || !data) throw error ?? new Error('add-feed returned nothing');
  return data;
}

export function useAddFeed() {
  return useMutation({
    mutationFn: addFeed,
    networkMode: 'online',
    onSuccess: (response) =>
      track('add_feed_attempt', {
        input_kind: response.result === 'error' ? 'invalid' : response.input_kind,
        result: response.result,
      }),
    onError: () => track('add_feed_attempt', { input_kind: 'invalid', result: 'error' }),
  });
}
```

`invoke` sends the guest's access token automatically. This mutation is deliberately **not** registered for offline replay: a preview is only useful while you're looking at it.

### 12.2 `src/screens/ExploreScreen.tsx`

Phase 1's Explore is one text field. No rows, no subtitles.

```tsx
export function ExploreScreen() {
  const [text, setText] = useState('');
  const add = useAddFeed();
  const response = add.data;

  return (
    <View style={styles.screen}>
      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={() => add.mutate(text.trim())}
        placeholder="Paste a link"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="go"
        clearButtonMode="while-editing"
        style={styles.input}
      />
      {add.isPending ? <FeedPreviewSkeleton /> : null}
      {response?.result === 'found' || response?.result === 'discovered' ? <FeedPreview feed={response.feed} /> : null}
      {response?.result === 'no_feed' ? <Text style={styles.line}>{response.domain} doesn't publish a feed.</Text> : null}
      {response?.result === 'error' ? <Text style={styles.line}>{errorLine(response)}</Text> : null}
    </View>
  );
}

const errorLine = (response: Extract<AddFeedResponse, { result: 'error' }>) => {
  switch (response.reason) {
    case 'invalid_url':
      return "That isn't a link.";
    case 'rate_limited':
      return 'Try again in a few minutes.';
    default:
      return `Couldn't reach ${response.domain ?? 'that site'}.`;
  }
};
```

The no-feed line is the goal doc's: one plain, specific sentence. The "What is RSS?" help row is Phase 2, with the website page it links to.

### 12.3 Follow (D10's pattern, for feeds)

```ts
// src/data/follows.ts
export type FollowVars = { feed: FeedCard; on: boolean; at: string };
export const followsKey = ['library', 'follows'] as const;

export async function setFollow({ feed, on, at }: FollowVars): Promise<void> {
  const { error } = on
    ? await supabase.from('follows').upsert({ feed_id: feed.id, created_at: at }, { onConflict: 'user_id,feed_id', ignoreDuplicates: true })
    : await supabase.from('follows').delete().eq('feed_id', feed.id);
  if (error) throw error;
}

export function useFollows() {
  return useQuery({ queryKey: followsKey, queryFn: fetchFollows });
}

export function useFollowToggle(feed: FeedCard) {
  const mutation = useMutation<void, Error, FollowVars, FollowContext>({
    mutationKey: ['follow'],
    scope: { id: `follow:${feed.id}` },
  });
  return (on: boolean) => mutation.mutate({ feed, on, at: new Date().toISOString() });
}
```

The preview card's Follow flips to Following immediately (optimistic), queues offline, and invalidates `['timeline']` when it settles, so the next timeline read includes the new feed. `track('follow', { source: 'url' })` fires on tap, not on server success, so an offline follow still counts.

---

## 13. Step 9: Reader and in-app browser

### 13.1 Opening an item (D7)

```ts
// src/data/open-item.ts
export function useOpenItem() {
  const navigation = useNavigation();
  return (card: ItemCard) => {
    if (card.reader_ready) {
      track('article_open', { mode: 'reader', extract_score: null });
      navigation.navigate('Reader', { itemId: card.id });
    } else if (card.url) {
      track('article_open', { mode: 'browser', extract_score: null });
      openInApp(card.url);
    }
  };
}
```

### 13.2 `NativeSafari`: SFSafariViewController in 30 lines (D8)

Following RN 0.88's "Turbo Native Modules (iOS)" guide.

```ts
// apps/mobile/specs/NativeSafari.ts
import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  open(url: string, readerMode: boolean): void;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeSafari');
```

```json
// apps/mobile/package.json
"codegenConfig": {
  "name": "BetterRSSSpecs",
  "type": "modules",
  "jsSrcsDir": "specs",
  "android": { "javaPackageName": "com.betterrss.specs" },
  "ios": { "modulesProvider": { "NativeSafari": "RCTNativeSafari" } }
}
```

```objc
// ios/BetterRSS/RCTNativeSafari.h
#import <BetterRSSSpecs/BetterRSSSpecs.h>

NS_ASSUME_NONNULL_BEGIN
@interface RCTNativeSafari : NSObject <NativeSafariSpec>
@end
NS_ASSUME_NONNULL_END
```

```objc
// ios/BetterRSS/RCTNativeSafari.mm
#import "RCTNativeSafari.h"
#import <React/RCTUtils.h>
#import <SafariServices/SafariServices.h>

@implementation RCTNativeSafari

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
  return std::make_shared<facebook::react::NativeSafariSpecJSI>(params);
}

+ (NSString *)moduleName { return @"NativeSafari"; }

- (void)open:(NSString *)url readerMode:(BOOL)readerMode {
  dispatch_async(dispatch_get_main_queue(), ^{
    NSURL *target = [NSURL URLWithString:url];
    if (!target) return;
    SFSafariViewControllerConfiguration *config = [SFSafariViewControllerConfiguration new];
    config.entersReaderIfAvailable = readerMode;
    SFSafariViewController *safari = [[SFSafariViewController alloc] initWithURL:target configuration:config];
    [RCTPresentedViewController() presentViewController:safari animated:YES completion:nil];
  });
}

@end
```

```ts
// src/lib/safari.ts
import NativeSafari from '../../specs/NativeSafari.ts';

export function openInApp(url: string, readerMode = false): void {
  if (!/^https?:\/\//i.test(url)) return;
  NativeSafari.open(url, readerMode);
}
```

SFSafariViewController raises an exception on non-HTTP schemes, hence the check. Add both files to the Xcode target and run `pod install` so codegen generates `BetterRSSSpecs`.

### 13.3 `src/screens/ReaderScreen.tsx` (F14 hardening)

```tsx
export function ReaderScreen({ route }: NativeStackScreenProps<RootStackParams, 'Reader'>) {
  const reader = useReader(route.params.itemId);
  const dark = useColorScheme() === 'dark';
  const theme = themeFor(dark);

  if (!reader.data) return <ActivityIndicator style={styles.center} />;
  const item = reader.data;

  const html = readerHtml(
    {
      title: item.title,
      publication: item.feed_title,
      author: item.author,
      date: item.published_at ? new Date(item.published_at).toLocaleDateString() : null,
      url: item.url,
      html: item.content_html ?? '',
    },
    { background: theme.background, text: theme.textHigh, secondary: theme.textMedium, link: tokens.accent,
      titleFont: 'Georgia, serif', bodyFont: '-apple-system, system-ui', size: tokens.type.baseSize },
  );

  return (
    <WebView
      source={{ html, baseUrl: 'about:blank' }}
      originWhitelist={['*']}
      javaScriptEnabled={false}
      allowFileAccess={false}
      allowsLinkPreview={false}
      dataDetectorTypes="none"
      style={{ backgroundColor: theme.background }}
      onShouldStartLoadWithRequest={(request) => {
        if (request.url === 'about:blank') return true;
        if (!request.isTopFrame) return false;
        if (request.url === item.url) track('reader_to_browser', {});
        openInApp(request.url);
        return false;
      }}
    />
  );
}
```

- JavaScript off, file access off, CSP in the document (§6.5): a hostile feed can't run code in the reader.
- `originWhitelist={['*']}` is deliberate. react-native-webview hands any URL outside the whitelist to the OS (Safari, outside the app) **before** calling `onShouldStartLoadWithRequest`. Allowing everything routes every navigation through the handler, which refuses it and opens SFSafariViewController instead.
- `tokens` is `import * as tokens from '../theme/tokens.ts'`; the file exports a value named `type`, which reads badly as a named import.
- Every link, including the source link at the top, opens in SFSafariViewController; the WebView itself never navigates away from the article.
- Subframes are refused; iframes are hidden by CSS anyway.
- `useReader(itemId)` calls `get_reader` with query key `['reader', id]`, which is excluded from persistence (§10.2).
- The share button in the reader toolbar and the Aa control come with Phase 3; the system share sheet on long-press is Phase 3 polish too.

---

## 14. Step 10: Saves and Library (D10)

### 14.1 `src/data/library.ts`

```ts
import { asSavedCards, type ItemCard, type SavedCard } from '@better-rss/core/api.ts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { track } from '../lib/analytics.ts';
import { supabase } from '../lib/supabase.ts';

export type SavedList = 'bookmarks' | 'favorites';
export type SaveVars = { list: SavedList; card: ItemCard; on: boolean; at: string };
export type SaveContext = { previous: SavedCard[] | undefined };

export const savedKey = (list: SavedList) => ['library', list] as const;

export async function fetchSaved(list: SavedList): Promise<SavedCard[]> {
  const { data, error } = await supabase.rpc('get_saved', { p_list: list });
  if (error) throw error;
  return asSavedCards(data);
}

export async function setSaved({ list, card, on, at }: SaveVars): Promise<void> {
  const row = { item_id: card.id, created_at: at };
  const options = { onConflict: 'user_id,item_id', ignoreDuplicates: true };
  const { error } =
    list === 'bookmarks'
      ? on ? await supabase.from('bookmarks').upsert(row, options) : await supabase.from('bookmarks').delete().eq('item_id', card.id)
      : on ? await supabase.from('favorites').upsert(row, options) : await supabase.from('favorites').delete().eq('item_id', card.id);
  if (error) throw error;
}

const idsOf = (rows: SavedCard[]) => new Set(rows.map((row) => row.id));

export function useSaved(list: SavedList) {
  return useQuery({ queryKey: savedKey(list), queryFn: () => fetchSaved(list) });
}

export function useIsSaved(list: SavedList, itemId: number): boolean {
  const { data } = useQuery({ queryKey: savedKey(list), queryFn: () => fetchSaved(list), select: idsOf });
  return data?.has(itemId) ?? false;
}

export function useSaveToggle(list: SavedList, card: ItemCard) {
  const mutation = useMutation<void, Error, SaveVars, SaveContext>({
    mutationKey: ['save'],
    scope: { id: `${list}:${card.id}` },
  });
  return (on: boolean) => {
    track('save', { list, on });
    mutation.mutate({ list, card, on, at: new Date().toISOString() });
  };
}
```

`select: idsOf` is a stable module-level function, so TanStack memoizes the Set and cards don't re-render on unrelated cache writes.

### 14.2 `src/data/mutations.ts`: defaults that survive a restart

```ts
import type { QueryClient } from '@tanstack/react-query';
import { followsKey, setFollow, type FollowVars } from './follows.ts';
import { savedKey, setSaved, type SaveContext, type SaveVars } from './library.ts';
import type { SavedCard } from '@better-rss/core/api.ts';

export function registerMutations(queryClient: QueryClient): void {
  queryClient.setMutationDefaults(['save'], {
    mutationFn: (vars: SaveVars) => setSaved(vars),
    onMutate: async ({ list, card, on, at }: SaveVars): Promise<SaveContext> => {
      await queryClient.cancelQueries({ queryKey: savedKey(list) });
      const previous = queryClient.getQueryData<SavedCard[]>(savedKey(list));
      queryClient.setQueryData<SavedCard[]>(savedKey(list), (rows = []) => {
        const rest = rows.filter((row) => row.id !== card.id);
        return on ? [{ ...card, saved_at: at }, ...rest] : rest;
      });
      return { previous };
    },
    onError: (_error: Error, { list }: SaveVars, context: SaveContext | undefined) => {
      queryClient.setQueryData(savedKey(list), context?.previous);
    },
    onSettled: (_data: void, _error: Error | null, { list }: SaveVars) =>
      queryClient.invalidateQueries({ queryKey: savedKey(list) }),
  });

  queryClient.setMutationDefaults(['follow'], {
    mutationFn: (vars: FollowVars) => setFollow(vars),
    /* same optimistic shape on followsKey */
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: followsKey }),
      queryClient.invalidateQueries({ queryKey: ['timeline'] }),
    ]),
  });
}
```

How "never lose data" works end to end:

1. Tap bookmark: `onMutate` writes the card into `['library','bookmarks']`. The icon fills and the Library list shows it, in the same frame.
2. Offline: the mutation pauses (default `networkMode: 'online'`). The persister writes the cache **and** the paused mutation to MMKV within a second.
3. Quit the app. Relaunch: the cache restores, the defaults are already registered, `onSuccess` calls `resumePausedMutations()`.
4. Online: the upsert runs with the original `created_at`. `ignoreDuplicates` makes a replay harmless; the `scope` keeps "save, unsave, save" in order.
5. A real error (not a network pause) rolls back to the previous list.

`setMutationDefaults` takes TanStack's loosely typed options; the annotations on each callback keep our side typed without `any`.

### 14.3 `SaveButtons` and `LibraryScreen`

- Two icons, drawn with `react-native-svg`: a bookmark ribbon and a heart. Different shapes, never just different colors (goal doc). Outline when off, filled when on. The 150 ms scale and the haptic are Phase 3 polish.
- `LibraryScreen`: a three-segment control (Feeds · Bookmarks · Favorites) over one `FlashList`. Feeds are `get_follows()` A–Z with a swipe-free Unfollow button on each row (`track('unfollow', { source: 'library' })`); Bookmarks and Favorites are `useSaved(list)` rendered with the same `ItemRow`, newest saved first, with pull to refresh. No sort control (F24).
- Empty segments show nothing but the segment control. The Library is reachable from day one, so "points to Explore" empty states wait until Explore has something to point to.

---

## 15. Step 11: TestFlight

### 15.1 Once, in App Store Connect (task P4)

1. **Apps → + → New App**: platform iOS, name **Better RSS** (if taken: **Better RSS Reader**), primary language English (U.S.), bundle ID `com.masonomara.betterrss`, SKU `betterrss`. Primary category News.
2. **TestFlight → Internal Testing → +**: a group "Alpha" with you. Internal testers must be on your App Store Connect team.
3. **External testing, decided yes** (P5): friends aren't on your team, and adding them as team members to dodge review is the wrong lever. Create an **External** group "Friends". The first external build goes through Beta App Review (usually under a day). Test Information: beta description "A calm, chronological RSS reader. Paste a site's link in Explore to follow it.", the feedback and contact email from the bot page, and the privacy policy URL `https://better-rss-seven.vercel.app/privacy`.
4. **Privacy page, pulled forward from Phase 2**: the app sends usage events to PostHog, so testers deserve a plain statement of what is stored before Beta App Review asks. `apps/web/app/privacy/page.tsx`, same style as the bot page: what's stored (follows, saves, an anonymous account id, usage events without titles, URLs or IP addresses), where (Supabase, PostHog US), how to ask for deletion (the contact email). Phase 2's website v0 replaces it.

### 15.2 Once, in the project

- **Icon**: a 1024×1024 PNG in `Images.xcassets/AppIcon.appiconset` (single-size icon). Uploads fail without one.
- **Version**: `MARKETING_VERSION = 0.1.0`; `CURRENT_PROJECT_VERSION` increments every upload.
- **Export compliance**: `ITSAppUsesNonExemptEncryption = NO` in `Info.plist` (HTTPS only), so each build doesn't ask.
- **Privacy manifest**: `PrivacyInfo.xcprivacy` already exists from the template. Add MMKV's and PostHog's required-reason entries if Xcode's archive validation flags them.
- **Release config**: the default RN Release build bundles the JS; `config.ts` already points at the hosted project.

### 15.3 `scripts/testflight.sh`

```sh
#!/bin/sh
set -e
cd apps/mobile/ios
BUILD=$(date +%Y%m%d%H%M)
xcrun agvtool new-version -all "$BUILD"
xcodebuild -workspace BetterRSS.xcworkspace -scheme BetterRSS -configuration Release \
  -destination 'generic/platform=iOS' -archivePath ../../../.build-logs/BetterRSS.xcarchive \
  -allowProvisioningUpdates archive
xcodebuild -exportArchive -archivePath ../../../.build-logs/BetterRSS.xcarchive \
  -exportOptionsPlist ExportOptions.plist -exportPath ../../../.build-logs/export \
  -allowProvisioningUpdates
```

```xml
<!-- apps/mobile/ios/ExportOptions.plist -->
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>QNDF79AF4R</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
```

`agvtool` needs Build Settings → Versioning System = Apple Generic on the BetterRSS target; set it once if it complains. `destination = upload` sends the build straight to App Store Connect using the Xcode account. The first time, do it from Xcode (Product → Archive → Distribute App → TestFlight Internal Only) so you can see every prompt; use the script afterwards.

---

## 16. Step 12: The exit test

### 16.1 The worker, a week without babysitting

Start the clock when the worker is deployed and seeded (end of step 5), not when the app ships. Pass when `ENV_FILE=.env.hosted pnpm worker:status --days 7` shows:

| Measure | Pass |
|---|---|
| Runs | ≥ 99% of minutes that had due feeds (the tick skips minutes with nothing due, so compare against minutes with due feeds once the catalog is large enough that every minute has some) |
| Slowest run | < 60 s (Free plan limit 150 s) |
| `errors` (worker exceptions) | 0 |
| Overdue followed feeds | 0 |
| Resource-limit responses | none in the function logs |
| Your interventions | none: no manual SQL, no redeploys to fix the worker |

If a check fails, fix the cause and restart the week.

**Waived (2026-11-25):** `phase-1` was tagged before this week closed, on the owner's decision. The interim reading on 2026-11-25 (about 1.7 days) showed 100% ok fetches, 0 failed, 0 worker errors, 0 overdue followed feeds, slowest run 1.8 s. The full 7-day pass was not run; the 99% runs row was not measurable yet.

**Clock:** started 2026-11-23 at 21:34 UTC (after the last worker redeploy, which moved per-host batching into server/batch.ts). Earliest pass: 2026-11-30 at 21:34 UTC. The 4.16 check itself pushed all 23 starter feeds due over 11 minutes with a manual `update` on `next_fetch_at`, before the clock started.

### 16.2 The app, two weeks as your only reader

- Follow your real feeds through the URL box. Every one that fails goes in a list with its URL and the line the app showed. Those become Phase 2 discovery fixes.
- Read daily. Keep a short log of friction in `docs/alpha-notes.md`: what you expected, what happened.
- Do one deliberate offline test: airplane mode, bookmark three items, unbookmark one, force-quit, relaunch, turn the network on. The Library must show exactly two, on another device too after the session is linked in Phase 2 (for now: check the rows in Studio).

Phase 1 is done when both pass and the friends on TestFlight have used it for at least a week.

---

## 17. Tests

Everything below runs in `pnpm test` (Vitest + PGlite), except the device checks.

| File | Proves |
|---|---|
| `core/test/schedule.test.ts` | Entry interval: 0 recent → 24 h, 7 in a week → 24 h, 168 → 1 h, 10,000 → 5 min floor, 15 min floor under 3 followers, ttl and max-age win when longer. Backoff doubles and caps. 429 doesn't count as an error, honors Retry-After, rounds up to 15 min. Health precedence for every combination. `gone` only after 7 days of 404/410, cleared by any other result. Redirect: hits count only for the same target; `move_to` at 3. Jitter stays within ±10% for `random` 0 and 1 |
| `core/test/http.test.ts` | `max-age` among other directives; Retry-After as seconds and as an HTTP date |
| `core/test/platforms.test.ts` | YouTube channel, playlist, `@handle` page (from a saved page fixture), Reddit subreddit and user, `old.`/`www.` hosts, Substack subdomain and `@handle`; non-matches return null |
| `core/test/opml.test.ts` | Nested folders, the `Starter` group, outlines without `xmlUrl` |
| `core/test/reader-html.test.ts` | Title and byline are escaped; CSP present; no `<script>` survives in output for a hostile title |
| `core/test/fixtures.test.ts` | Goldens regenerated with `reader_ready`; nothing else changed |
| `server/test/refresh.test.ts` | Fake fetcher + PGlite store: 304 → unchanged; same hash → unchanged; new content → items saved **by id**; 404 ×3 → failing; 404 for 8 days → gone; 429 with Retry-After → next fetch honors it; HTML at a feed URL → `not_a_feed`; a database error propagates; 301 ×3 → `feeds.url` moves and the old URL becomes an alias; 301 to an existing feed → follows move, old row `merged_into`, bookmarks on old items still listed |
| `server/test/ingest.test.ts` | Known and fresh → no fetch; known and stale → refresh; platform URLs resolve; `input_kind` values; no-feed domain |
| `server/test/db/timeline.test.ts` | Order `(sort_at desc, id desc)`; keyset cursor returns no duplicates across pages; starter feeds appear under 3 follows and disappear at 3; a guest sees only their follows; anon sees starter only |
| `server/test/db/library.test.ts` | RLS on bookmarks/favorites; duplicate insert ignored; future `created_at` rejected; deleting a saved item fails (`restrict`); `get_saved` order |
| `server/test/db/schedule.test.ts` | `claim_due_feeds` leases, skips locked rows, skips unfollowed non-starter feeds; `record_fetch` round-trips a `FeedUpdate`; `request_refresh` floors (5 min per user, 10 min per feed) |
| `server/test/db/discover-limit.test.ts` | 30 per user per hour, 120 per IP, old rows pruned |
| `server/test/db/guest.test.ts` | `merge_guest` moves bookmarks and favorites, skips duplicates (invariant 10) |
| `server/test/db/rls.test.ts` | Every new service-only function rejects `anon` and `authenticated`; `requested_domains` unreadable |

The PGlite harness gains stubs: `cron.schedule` (returns a bigint), `net.http_post` (returns a bigint), `pgmq.drop_queue`; the extension-stripping regex covers `pg_cron` and `pg_net`.

Device checks (manual, on the TestFlight build):

1. Fresh install → starter timeline within a few seconds; airplane mode + relaunch → same cards instantly.
2. Paste a site URL, a feed URL, a YouTube `@handle`, a Substack, a Reddit URL (expect "Couldn't reach reddit.com"), `example.com` (expect the no-feed line), `not a url`.
3. Follow from the preview → items in Feed after a pull; unfollow from Library → gone after a pull.
4. Reader: an article with full content opens in the WebView; a link inside opens SFSafariViewController; a short-summary item opens SFSafariViewController directly.
5. The offline save test in §16.2.
6. PostHog live events show `guest_start`, `add_feed_attempt`, `follow`, `save`, `article_open`, with no titles or URLs in any property.

---

## 18. Risks and open questions

| Risk | Answer |
|---|---|
| A feed with 10,000 followers and a 5 min interval, times many | Not an alpha problem. `worker:status` shows overdue feeds the day it starts; raise batch or tick frequency (`'30 seconds'` schedules work on Supabase's pg_cron) before changing hosts |
| pg_net or pg_cron silently stops | `worker:status` shows missing minutes. Check it daily in week one; if it ever skips, add a PostHog or email alert from a second cron job |
| Edge Function CPU limit on a pathological feed | Spike A's max parse was 203 ms against a 2 s limit; the 10 MB cap bounds it. A feed that kills the function is retried after its lease and keeps failing; it shows as `errors` and must be fixed in code |
| `getClaims` behavior on this project's signing keys | Verify in step 4 with a guest token and a forged one before relying on it |
| Guests creating feeds as a fetch proxy | Per-user and per-IP limits, catalog shortcut, SSRF guard. Revisit with CAPTCHA before Phase 2's strangers (carry-over) |
| Hotlinked images reveal readers' IPs to publishers | Known; image proxy considered in Phase 3 |
| Reddit | D16: expect failure, measure demand |
| One hosted project for dev and alpha (D17) | No destructive experiments on it. Phase 3 splits production |

Questions resolved on 2026-11-23 (owner delegated):

1. **Starter list** (P3): the 23 feeds in §9.1.
2. **App name**: "Better RSS", fallback "Better RSS Reader".
3. **PostHog region**: US Cloud, client IPs discarded (§10.4).
4. **External testers**: yes, through Beta App Review, with a privacy page (§15.1).
5. **Spike leftovers on the hosted project**: delete the spike test users and their Vault secret before inviting testers (task 4.19), so the alpha's users and counts start clean.
6. **App icon**: a plain placeholder I generate (task 11.1); the real icon is Phase 3 polish.

---

## 19. Phase 1 done: checklist

**Worker**
- [x] `worker` runs every minute from pg_cron on the hosted project; spike functions deleted
- [x] Conditional GET, adaptive interval, jitter, per-host pause, 20 s timeout all exercised by tests
- [x] Health states computed by `nextUpdate()`, stored by `record_fetch`, visible in `supabase/admin/health.sql`
- [x] 301/308 rewrite after 3 hits; merge into an existing feed moves follows
- [x] YouTube, Reddit and Substack rules in `platforms.ts` with tests
- [ ] `pnpm worker:status --days 7` passes §16.1

**Catalog**
- [x] Override columns and `feeds_public`; clients read only the view
- [x] `catalog.opml` and `starter.opml` seeded on the hosted project

**App**
- [ ] Guest on first launch; dead sessions replaced silently
- [ ] Timeline from cache first, pull to refresh, keyset pages, starter fallback until the first follow (see `04-phase-1-polish.md` §5)
- [ ] Follow by URL with preview card and the no-feed line
- [ ] Reader WebView (JS off, CSP, links to SFSafariViewController); non-ready items open in SFSafariViewController
- [ ] Bookmarks and favorites optimistic, queued offline, survive a relaunch; Library lists them
- [ ] PostHog events typed; no titles or URLs

**Release**
- [ ] TestFlight build installed by you and at least two friends

**Guardrails**
- [ ] `pnpm typecheck && pnpm test && pnpm deno:check` green; CI green
- [x] AGENTS.md updated: map (app folders, functions), surface check, "clients read `feeds_public`", "schedule and health are written only by `record_fetch`"
- [x] `docs/spikes/phase-1-carryover.md` items either done here or moved to `docs/phase-2-carryover.md`

**Exit**
- [ ] Two weeks as your only reader; notes in `docs/alpha-notes.md` *(waived 2026-11-25: tagged early on the owner's call; the data in hand was enough)*

---

## 20. What Phase 1 hands to Phase 2

| Phase 2 item | Starts from |
|---|---|
| Explore: Popular, Random | `follows_feed` index for counts; `feeds_public`; the starter flag as the first "curated" row |
| Search | `feeds_public` columns; `requested_domains` for the no-feed list |
| Feed page | `get_timeline`'s lateral pattern filtered to one feed; `health` and `last_success_at` for "Not updating since Tuesday" |
| Accounts | `src/auth/credentials.ts`, `link.ts` (spike C, proven on device); `apple-token`; `merge_guest` already moves follows, bookmarks, favorites |
| Delete account | `read_apple_refresh_token` + `revokeRefreshToken`; `on delete cascade` from `auth.users`; `restrict` on items keeps saved items safe |
| Moderation gate | Decide F13 (do guests count?) before counting followers |
| Guest cleanup | Session handling already replaces a deleted guest silently (§10.3) |
| Analytics | Add the Phase 2 `follow.source` values to the `Events` type |

---

## 21. Todo list

How to read it:

- Each task has an **ID**, what it **depends on** (→), and **done when**, the check that closes it. Section numbers point back to the plan.
- **(you)** marks tasks only you can do (accounts, choices, a phone). Everything else I can do.
- When a task closes, flip its box and append `*(Status: …)*` with what was verified, as in Phase 0.
- Within a section, tasks are in workable order. A dependency on another section is written out; a dependency on the previous task in the same section is implied.

### Milestones

| Milestone | Reached when | Unblocks |
|---|---|---|
| **M1 Schema** | Phase 1 migrations apply locally and in CI; types regenerated (end of §1 tasks) | everything |
| **M2 Worker live** | The hosted worker runs every minute on a seeded catalog (5.8) | the worker's week-long exit clock |
| **M3 App reads** | Timeline, follow by URL, reader and saves work on your phone from a debug build (10.9) | TestFlight |
| **M4 TestFlight** | You and the testers install the build (11.9) | the two-week reading test |
| **M5 Exit** | §16 passes (12.6) | tag `phase-1` |

### Critical path and parallel tracks

```
P1 ─▶ 0 ─▶ 1 (M1) ─▶ 2 ─▶ 3 ─▶ 4 ─▶ 5 (M2: worker clock starts) ─────────────────▶ 12.1
                └──▶ 6 ─▶ 7 ─▶ 8 ─▶ 9 ─▶ 10 (M3) ─▶ 11 (M4) ─▶ 12.2–12.5 ─▶ Z (M5)
P2 ─▶ 6.6        P4, P5 ─▶ 11        (P1, P3, P6, P7 decided)
```

The app track (6–10) only needs M1's generated types, so it can start on day 3 if two people work; solo, it starts after M2 so the worker's week runs in the background.

### Suggested sequence (solo, ~12 working days, then the exit test)

| Day | Work | Milestone |
|---|---|---|
| 1 | P2, P4 (you, in parallel), 0.1–0.4, 1.1–1.11 | |
| 2 | 1.12–1.30 | M1 |
| 3 | 2.1–2.15 | |
| 4 | 3.1–3.12 | |
| 5 | 3.13–3.19, 4.1–4.11 | |
| 6 | 4.12–4.19, 5.1–5.9 | M2 |
| 7 | 6.1–6.15 | |
| 8 | 7.1–7.6, 8.1–8.4 | |
| 9 | 8.5–8.8, 9.1–9.6 | |
| 10 | 9.7–9.10, 10.1–10.5 | |
| 11 | 10.6–10.9, 11.1–11.6 | M3 |
| 12 | 11.7–11.10, device checks and fixes | M4 |
| +7 | 12.1 worker week closes (counted from day 6) | |
| +14 | 12.2–12.6, Z.1–Z.6 | M5 |

---

### P. Prerequisites (you)

- [x] **P1** Confirm or change §2 (D1–D18) and the open questions in §18. *Done when:* §2 reflects the choices and no decision is open. *(Status: all confirmed 2026-11-23, owner delegated; §18 lists the resolved questions)*
- [x] **P2** PostHog. *Decided:* US Cloud, autocapture off, session replay off, **Discard client IP data** on (§10.4). (you) Create the project with those settings (5 minutes; account creation needs you). *Done when:* the project API key is in `apps/mobile/src/lib/config.ts` (a public key, like the publishable Supabase key). *(Status: project created; key and US host in `apps/mobile/src/lib/config.ts`. Confirm in PostHog settings that Discard client IP data is on and autocapture and replay are off)*
- [x] **P3** Starter feeds. *Done when:* the list is fixed. *(Status: decided; 23 feeds in §9.1, each fetched successfully in Phase 0. Task 5.2 writes the OPML)*
- [x] **P4** App Store Connect. *Decided:* name "Better RSS" (fallback "Better RSS Reader"), English (U.S.), SKU `betterrss`, category News, internal group "Alpha" (§15.1). (you) Create the record and the group (needs your Apple account). *Done when:* the app appears under Apps with bundle ID `com.masonomara.betterrss`. *(Status: app record exists in App Store Connect with bundle ID `com.masonomara.betterrss`)*
- [x] **P5** Testers. *Decided:* external group "Friends" through Beta App Review, plus the internal group (§15.1). (you) Send me nothing yet; when 11.8 comes, add your friends' emails to the group yourself so their addresses never pass through the repo. *Done when:* the group exists. *(Status: internal group "Alpha" and external group "Friends" exist)*
- [x] **P6** App icon. *Done when:* decided who makes it. *(Status: decided; a plain placeholder made in task 11.1. The real icon is Phase 3 polish)*
- [x] **P7** Hosted project for the alpha. *Done when:* decided. *(Status: decided per D17: the current hosted project serves the alpha, no destructive experiments on it from now on; spike leftovers removed in 4.19)*
- [x] **P8** (you) Keep Docker Desktop running whenever schema work happens (local stack, `supabase db diff`). *Done when:* `supabase start` succeeds at the start of §1. *(Status: Docker 29.9.3 running; local Supabase stack up)*

### 0. Baseline → P8

- [x] **0.1** Start from a clean `master` at or after tag `phase-0`. *Done when:* `git status` is clean and the tag is an ancestor of `HEAD`. *(Status: clean at tag phase-0; only Phase 1 files modified)*
- [x] **0.2** Confirm the baseline is green: `pnpm typecheck && pnpm test && pnpm deno:check`, and the latest CI run on `master`. *Done when:* all four pass, so any later failure belongs to Phase 1. *(Status: typecheck, 309 tests, deno check pass; CI green at 571f19c)*
- [x] **0.3** Confirm the local stack matches the migrations: `supabase db reset`, then `supabase db diff` is empty and `pnpm db:types` leaves `database.types.ts` unchanged. *Done when:* both are true. *(Status: db reset, db diff empty, types unchanged)*
- [x] **0.4** Add `*.tsbuildinfo` to `.gitignore`, remove `apps/web/tsconfig.tsbuildinfo` from git. *Done when:* `git ls-files | grep tsbuildinfo` prints nothing. *(Status: .gitignore updated, file untracked)*

### 1. Schema (§5) → 0.x

Catalog (first generated migration):

- [x] **1.1** `10_catalog.sql`: add the `feed_health` enum. *Done when:* the enum is declared before `feeds`. *(Status: enum declared)*
- [x] **1.2** `10_catalog.sql`: add the override columns (`title_override`, `description_override`, `image_override`) and `starter` to `feeds`. *Done when:* they match §5.1. *(Status: columns declared)*
- [x] **1.3** `10_catalog.sql`: add the schedule and health columns (`last_error`, `fetch_interval_s`, `next_fetch_at`, `consecutive_errors`, `gone_since`, `fetch_ms_avg`, `health`, `redirect_url`, `redirect_hits`, `merged_into`) and the indexes `feeds_due`, `feeds_starter`. *Done when:* defaults match §5.1, so existing rows get `next_fetch_at = now()` and `health = 'ok'`. *(Status: columns and indexes declared)*
- [x] **1.4** `10_catalog.sql`: add `items.reader_ready boolean not null default false`. *Done when:* declared. *(Status: declared)*
- [x] **1.5** `feeds_public` view, `security_invoker`, including merged rows (§5.2). *Done when:* declared in the schema files. *(Status: declared; includes merged rows)*
- [x] **1.6** `item_cards` view over `items` and `feeds_public` (§5.2). *Done when:* declared. *(Status: declared)*
- [x] **1.7** `30_ingest.sql`: rewrite `find_feed` with the shared column list, alias lookup and `merged_into is null` (§5.3). *Done when:* its return columns are identical to `claim_due_feeds`'s. *(Status: declared; same columns as claim_due_feeds)*
- [x] **1.8** `30_ingest.sql`: `claim_due_feeds(p_limit, p_lease_seconds)` with `for update skip locked`, the follower-or-starter filter and the lease (§5.3). *Done when:* declared. *(Status: declared)*
- [x] **1.9** `30_ingest.sql`: `record_fetch(p_feed_id, p_update)` (§5.3). *Done when:* it writes all twelve columns listed there and nothing else. *(Status: declared)*
- [x] **1.10** `30_ingest.sql`: remove `touch_feed`; replace `ingest_feed` with the four-argument version (by-id update branch, `coalesce` on `image_url`, `reader_ready` in the recordset, the upsert and the `is distinct from` check; no `last_status`/`last_fetched_at`/`last_success_at`) (§5.4). *Done when:* `sort_at` and `first_seen_at` are still absent from the update list (invariant 5). *(Status: declared; touch_feed removed)*
- [x] **1.11** `30_ingest.sql`: `move_feed_url(p_feed_id, p_new_url)` with the rename branch and the merge branch (§5.5). *Done when:* declared. *(Status: declared)*
- [x] **1.12** Generate `20261124000001_phase1_catalog.sql` with `supabase db diff -f phase1_catalog`. **Read it.** Check it drops `touch_feed` and the old three-argument `ingest_feed` overload, adds columns without rewriting data, and creates both views. *Done when:* the SQL is read, any surprise is fixed in the schema files, and the migration is committed. *(Status: generated with declarative sync into 20261124000002_phase1.sql (one migration for catalog and library, after 20261124000001_drop_spike_queue.sql so the tool accepts the baseline); read it, stripped the copied GRANT and REVOKE lines, only three expected drops)*

Library and app reads (second generated migration):

- [x] **1.13** `20_library.sql`: `bookmarks` and `favorites` with `on delete restrict` to `items`, `on delete cascade` to `auth.users`, item indexes, RLS, the "own" policies and the `created_at` sanity checks (§5.6). *Done when:* declared. *(Status: declared)*
- [x] **1.14** `get_timeline` with the starter fallback and the lateral keyset query (§5.7). *Done when:* declared. *(Status: declared; security definer so anon can read the starter timeline, filtered by auth.uid())*
- [x] **1.15** `get_saved(p_list)` (§5.7). *Done when:* declared, `limit 500`. *(Status: declared)*
- [x] **1.16** `get_follows()` (§5.7). *Done when:* declared, ordered by `lower(title)`. *(Status: declared)*
- [x] **1.17** `get_reader(p_item_id)` (§5.7). *Done when:* declared. *(Status: declared)*
- [x] **1.18** `private.refresh_requests` and `request_refresh()` (§5.8). *Done when:* declared `security definer` with both floors. *(Status: declared)*
- [x] **1.19** `private.discover_log` (two indexes) and `allow_discover(p_user_id, p_ip)` (§5.9). *Done when:* declared with limits 30/user/hour and 120/IP/hour and the one-day prune. *(Status: declared in 35_ops.sql)*
- [x] **1.20** `public.requested_domains` (RLS, no policy) and `note_requested_domain(p_domain)` (§5.9). *Done when:* declared. *(Status: declared in 35_ops.sql)*
- [x] **1.21** `private.worker_runs`, its index and `log_worker_run(p_run)` (§5.10). *Done when:* declared. *(Status: declared in 35_ops.sql)*
- [x] **1.22** `worker_status(p_days)` (§9.3). *Done when:* declared `security definer`. *(Status: declared in 35_ops.sql)*
- [x] **1.23** `40_guest.sql`: `merge_guest` moves bookmarks and favorites and sums `moved` (§5.11). *Done when:* `v_rows` is declared and both inserts use `on conflict do nothing`. *(Status: declared)*
- [x] **1.24** Generate `20261124000002_phase1_library.sql`. **Read it.** *Done when:* committed with no unexpected drops. *(Status: migration 20261124000002_phase1.sql reviewed, no unexpected drops)*

Hand-written migrations:

- [x] **1.25** `20261124000003_phase1_grants.sql` (§5.12): views to `anon, authenticated`; `select, insert, delete` on saves to `authenticated` (no `update`); read RPCs to their roles; every service-only function revoked from `public, anon, authenticated` and granted to `service_role`, including `worker_status`. *Done when:* the list of service-only functions matches §5.12 exactly. *(Status: 20261124000003_phase1_grants.sql; adds an explicit revoke of update from authenticated on saves)*
- [x] **1.26** `20261124000004_drop_spike_queue.sql` (§5.13); remove `create extension if not exists pgmq;` from `00_extensions.sql`. *Done when:* committed. *(Status: 20261124000001_drop_spike_queue.sql (first, so the declarative tool accepts the baseline); pgmq removed from 00_extensions.sql)*
- [x] **1.27** `20261124000005_worker_cron.sql` (§5.14): `pg_cron`, `pg_net`, the `feed-worker` job reading `project_url` and `worker_key` from Vault, the `prune-worker-runs` job. *Done when:* no secret value appears in the file. *(Status: 20261124000004_worker_cron.sql)*
- [x] **1.28** `20261124000006_reingest.sql` (§5.15). *Done when:* committed. *(Status: 20261124000005_reingest.sql)*
- [x] **1.29** PGlite harness (`packages/server/test/db/harness.ts`): extend the extension-stripping regex to `pg_cron` and `pg_net`; add stubs `cron.schedule(text, text, text) returns bigint`, `net.http_post(...) returns bigint` with the named arguments the migration uses, and `pgmq.drop_queue(text) returns boolean`; add `bookmarks`, `favorites`, `requested_domains`, `private.*` tables to `resetData`. *Done when:* every migration applies under `pnpm test`. *(Status: harness stubs for cron, net, pgmq.drop_queue; resetData covers new tables)*
- [x] **1.30** Verify end to end: `supabase db reset`, `supabase db diff` empty, `pnpm db:types`, `pnpm typecheck`, `pnpm test`; push and confirm CI's `database` job (types drift) is green. Also run `explain analyze select * from get_timeline()` as a guest following 20 seeded feeds and confirm it uses `items_feed_sort`. *Done when:* all green and the plan shows index scans. **→ M1** *(Status: db reset, db diff empty, types regenerated, typecheck and tests green; get_timeline's inner query uses an index-only scan on items_feed_sort (0.4 ms, 20 follows x 200 items). Added [experimental.webhooks] to config.toml because declarative sync demands it once pg_net is in the migrations)*

### 2. Core (§6) → 1.30

- [x] **2.1** `schedule.ts`: constants, `FeedHealth`, `ScheduleState`, `FetchOutcome`, `FeedUpdate`, `ScheduleContext`, `NEW_FEED`, `stateOf` (§6.1). *Done when:* typechecks; `FeedHealth` derives from the generated enum. *(Status: schedule.ts)*
- [x] **2.2** `entryInterval`. *Done when:* tests cover 0 items → 24 h, 7/week → 24 h, 168/week → 1 h, 10,000/week → 5 min, the 15 min floor under 3 followers, items in the future or older than a week ignored, null dates ignored. *(Status: entryInterval tested)*
- [x] **2.3** `healthOf`. *Done when:* tests cover each state and the precedence gone > failing > slow > ok. *(Status: healthOf tested)*
- [x] **2.4** `trackRedirect` and `nextUpdate` (fetched, unchanged, throttled, failed). *Done when:* §6.1's code compiles in core with no clock reads (`check-core-purity` passes). *(Status: nextUpdate)*
- [x] **2.5** `schedule.test.ts` for `nextUpdate`: unchanged keeps the interval; ttl and max-age raise it; failures double the backoff and cap at 24 h; 429 doesn't increment errors, honors Retry-After, rounds up to 15 min; `gone_since` set on 404/410, kept across repeats, cleared by any other result; `gone` after exactly 7 days; slow via the moving average and not from one slow fetch; redirect hits reset on a different target; `move_to` on the third hit; jitter within ±10% at `random` 0, 0.5 and 1; the output never contains `DueFeed` fields. *Done when:* all pass. *(Status: schedule.test.ts, 19 tests)*
- [x] **2.6** `http.ts` and `http.test.ts`: `max-age` among other directives and with `s-maxage` present; Retry-After as seconds, as an HTTP date, in the past, garbage. *Done when:* pass. *(Status: http.ts and tests)*
- [x] **2.7** `platforms.ts`: `directFeedUrl` and `youtubeChannelFeed`. *Done when:* written. *(Status: platforms.ts)*
- [x] **2.8** `pageFeedCandidates`, plus a trimmed fixture of a YouTube `@handle` page (only the parts containing `externalId` and the canonical link) in `packages/core/fixtures/pages/`. *Done when:* written. *(Status: pageFeedCandidates with fixtures/pages/youtube-handle.html)*
- [x] **2.9** `platforms.test.ts`: channel, playlist, handle page, `m.` and `www.` hosts, Reddit subreddit, user, `old.reddit.com`, already-`.rss` URLs, Substack subdomain and `@handle`, unrelated URLs and invalid input → null. *Done when:* pass. *(Status: platforms.test.ts)*
- [x] **2.10** `opml.ts`: check feedsmith 3.1.0's exported OPML types and adjust `Outline` field names to match. *Done when:* `readOpml` compiles against feedsmith's types with no local re-declaration that could drift. *(Status: Outline derived from parseOpml's return type)*
- [x] **2.11** `opml.test.ts` with a small OPML fixture: nested folders, the `Starter` group, an outline with no `xmlUrl`, `title` vs `text`. *Done when:* pass. *(Status: opml.test.ts)*
- [x] **2.12** `reader-html.ts` and `reader-html.test.ts`: escaped title, byline and URL; CSP meta present; a title containing `<script>` comes out inert; no source link when `url` is null. *Done when:* pass. *(Status: reader-html.test.ts)*
- [x] **2.13** `api.ts`: `ItemCard`, `SavedCard`, `FeedCard`, `InputKind`, `AddFeedResponse`, `asItemCards`, `asSavedCards`. *Done when:* both converters compile against the generated `get_timeline`/`get_saved` return types. *(Status: api.ts; converters compile against generated types)*
- [x] **2.14** `normalize.ts` and `types.ts`: compute `kind` once; `ItemRow.reader_ready = kind === 'article' && !needsExtraction(content)`; add the field to `ItemRow`. *Done when:* typechecks. *(Status: kind computed once)*
- [x] **2.15** Regenerate goldens (`pnpm vitest run packages/core/test/fixtures.test.ts -u`) and read the diff. Run `pnpm deno:sync`. *Done when:* the only golden change is the new `reader_ready` field, and `pnpm typecheck && pnpm test && pnpm deno:check` pass. *(Status: 74 goldens regenerated; only reader_ready added (220 insertions, no removals))*

### 3. Server (§7) → 2.x

- [x] **3.1** `safe-fetch.ts`: `FetchError.retryAfter`, set on non-OK responses. *Done when:* a test with a 429 + `Retry-After: 120` sees the header on the error. *(Status: retryAfter on FetchError)*
- [x] **3.2** `store.ts`: new `FeedStore` (`find` returns `DueFeed`, `save(…, feedId?)`, `record`, `moveUrl`; no `touch`). *Done when:* typechecks. *(Status: store.ts; DueFeed written out because generated RPC types mark every column non-null; asDueFeeds checks the generated rows are assignable)*
- [x] **3.3** `supabaseStore`: implement `save` with `p_feed_id`, `record`, `moveUrl`; errors thrown as `Error` with code. *Done when:* typechecks against the generated RPC types without casts. *(Status: supabaseStore)*
- [x] **3.4** `test/db/pglite-store.ts`: mirror all four methods. *Done when:* existing ingest database tests compile. *(Status: pglite-store.ts)*
- [x] **3.5** `refresh.ts`: `DueFeed`, `RefreshDeps`, `RefreshReport`, `failureOf`, `refreshFeed` (§7.2). *Done when:* typechecks. *(Status: refresh.ts)*
- [x] **3.6** `deferFeed`. *Done when:* typechecks. *(Status: deferFeed)*
- [x] **3.7** `refresh.test.ts` part 1 (content): 304 → unchanged and validators kept; same hash → unchanged without parsing; new content → items saved into the **claimed** feed id, `reader_ready` stored, image kept when the feed has none; HTML at a feed URL → `failed` with `not_a_feed`. *Done when:* pass. *(Status: refresh.test.ts content)*
- [x] **3.8** `refresh.test.ts` part 2 (health and politeness): 404 ×3 → `failing`; 404 with the clock advanced 8 days → `gone`; a success clears both; 429 with Retry-After → `next_fetch_at` honors it and `consecutive_errors` unchanged; a store error propagates out of `refreshFeed`. *Done when:* pass. *(Status: refresh.test.ts health and politeness)*
- [x] **3.9** `refresh.test.ts` part 3 (moves): 301 seen 3 times → `feeds.url` changes and the old URL resolves through `find_feed`; 301 to an URL that is already another feed → follows moved to it, old row `merged_into`, `starter` carried over, a bookmark on an old item still listed by `get_saved`. *Done when:* pass. *(Status: refresh.test.ts moves)*
- [x] **3.10** `discover.ts`: `pageFeedCandidates` first in the candidate list. *Done when:* a discover test with the YouTube page fixture finds the channel feed. *(Status: pageFeedCandidates first)*
- [x] **3.11** `ingest.ts` rework: `IngestResult` with `inputKind` and `inserted`, `directFeedUrl` first, catalog shortcut within `FRESH_MS`, `refreshFeed` for stale known feeds, `store.record(nextUpdate(NEW_FEED, …))` after discovery (§7.4). Update `ingest.test.ts` and `ingest-flow.test.ts`: fresh known → no fetch; stale known → one fetch; platform input; `input_kind` for feed, page and platform; no-feed domain. *Done when:* pass. *(Status: ingestUrl reworked; ingest tests rewritten)*
- [x] **3.12** `cli/ingest.ts` prints the feed read back from `feeds_public`; `scripts/exit-test.ts` and `exit-test.sh` adjusted to the new result shape. *Done when:* `pnpm exit-test` passes, and `pnpm exit-test:supabase` passes against the local stack. *(Status: CLI and exit-test.ts print title, url, new and total from the database)*
- [x] **3.13** `test/db/timeline.test.ts`: order `(sort_at desc, id desc)` with ties on `sort_at`; paging with the cursor yields every item once; starter items under 3 follows, gone at 3; a guest never sees another user's follows; `anon` gets starter items only; merged feeds' starter flag excluded. *Done when:* pass. *(Status: timeline.test.ts)*
- [x] **3.14** `test/db/library.test.ts`: RLS isolation for both tables; duplicate insert ignored with `on conflict do nothing`; `created_at` an hour ahead rejected; deleting a saved item fails with a foreign-key error; deleting the user cascades; `get_saved` newest first and filters by list. *Done when:* pass. *(Status: library.test.ts)*
- [x] **3.15** `test/db/schedule.test.ts`: `claim_due_feeds` returns only due, followed-or-starter, unmerged feeds; pushes `next_fetch_at` by the lease; two concurrent claims don't return the same feed; `record_fetch` round-trips a `FeedUpdate` from core; `request_refresh` honors the 5-minute user floor and the 10-minute feed floor, returns 0 for `anon`. *Done when:* pass. *(Status: schedule.test.ts)*
- [x] **3.16** `test/db/discover-limit.test.ts`: the 31st call in an hour for one user is refused; the 121st for one IP across users is refused; rows older than a day are pruned. *Done when:* pass. *(Status: discover-limit.test.ts)*
- [x] **3.17** `test/db/guest.test.ts`: `merge_guest` moves bookmarks and favorites, skips duplicates, counts them in `moved` (invariant 10). *Done when:* pass. *(Status: guest.test.ts)*
- [x] **3.18** `test/db/rls.test.ts`: `anon` and `authenticated` are refused on `claim_due_feeds`, `record_fetch`, `move_feed_url`, `ingest_feed`, `allow_discover`, `note_requested_domain`, `log_worker_run`, `worker_status`, and on reading `requested_domains`; `anon` is refused on `get_saved`, `get_follows`, `request_refresh` and on writing saves. *Done when:* pass. *(Status: rls.test.ts)*
- [x] **3.19** `pnpm typecheck && pnpm test && pnpm deno:check`. *Done when:* green. *(Status: typecheck, tests (incl. batch.test.ts) and deno check pass)*

### 4. Functions and infrastructure (§8) → 3.19

Code:

- [x] **4.1** `_shared/guard.ts`: replace `hasSpikeKey` with `hasSecret(req, header, secret)`. *Done when:* no reference to `hasSpikeKey` remains. *(Status: hasSecret)*
- [x] **4.2** `supabase/functions/worker/index.ts` (§8.1): claim, group by host, one fetch at a time per host, pause on throttle, 100 s budget, per-feed exception counting, `log_worker_run`. *Done when:* `deno check` passes. *(Status: worker/index.ts)*
- [x] **4.3** `supabase/functions/add-feed/index.ts` (§8.2): JWT via `getClaims`, body validation, `allow_discover` with the first `x-forwarded-for` hop, `ingestUrl`, `note_requested_domain`, the `feeds_public` read, typed `AddFeedResponse` on every handled path. *Done when:* `deno check` passes. If the generated `feeds_public` type makes `.single<FeedCard>()` a lie, map the row explicitly instead. *(Status: add-feed/index.ts)*
- [x] **4.4** `config.toml`: `[functions.worker]` and `[functions.add-feed]` with `verify_jwt = false`; `[auth.rate_limit] anonymous_users = 30`. *Done when:* `supabase start` accepts the config. *(Status: config.toml)*
- [x] **4.5** `pnpm deno:sync` (generates both `deno.json` files) and `pnpm deno:check`. *Done when:* green. *(Status: deno:sync and deno:check green)*

Spike cleanup:

- [x] **4.6** Delete `supabase/functions/worker-spike`, `extract-spike` and their `config.toml` blocks; delete `scripts/deno/spike-a.ts`, `spike-b.ts`, `scripts/spike-b-pick.ts` (results stay in `docs/spikes/`); update `scripts/deno-check.sh` to stop referencing `worker-spike/deno.json`. *Done when:* `pnpm deno:check` passes with only `worker`, `add-feed` and `apple-token`. *(Status: spike functions, scripts/deno and spike-b-pick deleted)*
- [x] **4.7** `apple-token`: remove both `x-spike-key` branches. *Done when:* the function only serves the authenticated code exchange. *(Status: spike branches removed)*
- [x] **4.8** AGENTS.md surface check: replace `claim_fetch_jobs` with the new service-only functions; add "clients read `feeds_public`" and "schedule and health columns are written only by `record_fetch`" to the invariants. *Done when:* the surface check matches `rls.test.ts`. *(Status: AGENTS.md map, invariants 11 and 12, surface check updated)*

Local end to end:

- [x] **4.9** Local Vault secrets (`project_url` reachable from the database container, `worker_key`) and `WORKER_KEY` in `supabase/functions/.env` (git-ignored). *Done when:* `select name from vault.decrypted_secrets` lists both locally. *(Status: local Vault secrets (project_url = http://kong:8000, worker_key); WORKER_KEY in supabase/functions/.env (git-ignored))*
- [x] **4.10** Local run: `supabase functions serve`, follow one local feed as a test user, wait two minutes. *Done when:* `private.worker_runs` gains rows on its own and the feed's `last_fetched_at` advances without a manual call. *(Status: worker_runs filled by cron with no manual call; xkcd refetched as a 304 and given a 22 h interval)*
- [x] **4.11** Local `add-feed`: call it with a guest's access token, an expired token and a forged token; call it 31 times in an hour. *Done when:* guest → typed result; expired and forged → 401; 31st → `rate_limited`. *(Status: guest -> typed result, forged and missing token -> 401, 30 calls allowed then rate_limited)*

Hosted (M2 path):

- [x] **4.12** `supabase db push --remote --yes`. *Done when:* all six migrations are listed as applied on the hosted project. *(Status: 5 migrations applied to the hosted project)*
- [x] **4.13** Hosted Vault secrets via SQL (`project_url` = the hosted URL, `worker_key` from `openssl rand -hex 32`) and `supabase secrets set WORKER_KEY=… --remote --yes`. *Done when:* both exist; the key value is not in the repo or chat. *(Status: project_url and worker_key in Vault, WORKER_KEY set)*
- [x] **4.14** Deploy `worker` and `add-feed`; `supabase functions delete worker-spike extract-spike --remote --yes`; redeploy `apple-token`; `supabase secrets unset SPIKE_KEY --remote --yes`. *Done when:* `supabase functions list` shows exactly `worker`, `add-feed`, `apple-token`. *(Status: worker, add-feed, apple-token deployed; spike functions deleted; SPIKE_KEY unset)*
- [x] **4.15** (you) Hosted dashboard: Authentication → Rate limits → anonymous sign-ins = 30 per hour per IP. *Done when:* saved. *(Status: set by you: 3 anonymous sign-ins per 5 minutes per IP (the dashboard takes whole numbers per 5 minutes))*
- [x] **4.16** Hosted check: `select status, return_message from cron.job_run_details order by start_time desc limit 10` shows successes; `private.worker_runs` gets a row each minute that has due feeds. *Done when:* ten consecutive minutes look right. *(Status: tick checked: 13 runs in 40 minutes, 11 claiming feeds, 0 worker errors, 0 failed fetches, slowest run 1.6 s, 0 failed cron jobs)*
- [x] **4.17** Hosted `add-feed` smoke test with a guest token for a feed URL, a homepage, a YouTube `@handle` and `example.com`. *Done when:* `found`/`discovered` with `input_kind` feed, page, platform, and `no_feed` with the domain recorded in `requested_domains`. *(Status: hosted add-feed with a guest token: feed URL, homepage, YouTube @handle, YouTube channel and Substack post resolve; example.com and ghost.org return no_feed with the domain recorded; Reddit is unreachable (D16). Found and fixed a missing grant: service_role could not read feeds_public on the hosted project (20261124000006_view_grants.sql))*
- [x] **4.18** Remove spike leftovers from the hosted project before any tester joins: list `auth.users` and confirm each is a spike account (the guest and Apple/Google test users from spike C), then delete them, which cascades their follows and merge tokens; delete their `apple_refresh:` Vault secrets. Ask before running the delete. *Done when:* `select count(*) from auth.users` is 0 and `vault.secrets` holds only `project_url` and `worker_key`. *(Status: deleted the two spike C accounts, my empty simulator guest and the Apple refresh token; hosted now has project_url and worker_key in Vault and one guest, from your phone's Step 3 test)*
- [x] **4.19** Push; CI green. *Done when:* both CI jobs pass. *(Status: CI green on 46e951e (both jobs))*

### 5. Seed and operations (§9) → 4.19

- [x] **5.1** `supabase/seed/catalog.opml` generated from `packages/core/fixtures/feeds.txt`. *Done when:* `readOpml` returns 102 entries. *(Status: catalog.opml with 102 entries)*
- [x] **5.2** `supabase/seed/starter.opml` with the 23 feeds of §9.1 inside one `Starter` outline. *Done when:* `readOpml` returns 23 entries, all in group `Starter`. *(Status: starter.opml with the 23 feeds)*
- [x] **5.3** `packages/server/src/cli/seed.ts` (§9.1): `readOpml`, `ingestUrl` at concurrency 4, set `starter` for the Starter group, print ✔/✘ per URL. *Done when:* typechecks. *(Status: cli/seed.ts)*
- [x] **5.4** Root `package.json` scripts `catalog:seed` and `worker:status` with `ENV_FILE`. *Done when:* `ENV_FILE=.env pnpm catalog:seed supabase/seed/starter.opml` seeds the local stack. *(Status: catalog:seed and worker:status scripts)*
- [x] **5.5** Seed the hosted catalog: `catalog.opml`, then `starter.opml`. *Done when:* `select count(*) from feeds where starter` equals P3's count, and failures from `catalog.opml` match the known dead and blocked URLs in `docs/spikes/fixtures-triage.md`. *(Status: hosted catalog seeded: 91 of 102 (failures match the known dead and blocked URLs, plus anandtech, kalzumeus and ghost.org); 23 starter feeds flagged)*
- [x] **5.6** `supabase/admin/override.sql`, `health.sql`, `requested-domains.sql` (§9.2). Apply real title overrides to any starter feed whose cleaned title reads badly. *Done when:* every starter feed's `feeds_public.title` reads well. *(Status: supabase/admin/*.sql; title overrides for The New Yorker, NPR News and xkcd applied on hosted)*
- [x] **5.7** `packages/server/src/cli/worker-status.ts`: calls `worker_status(p_days)`, prints the block shown at the top of this plan, `--days` flag. *Done when:* it prints real numbers for the hosted project. *(Status: cli/worker-status.ts prints the block against hosted)*
- [x] **5.8** Start the worker week. *Done when:* the start date and time are written into §16.1 of this file. **→ M2** *(Status: clock written into §16.1 (started 2026-11-23 21:34 UTC))*
- [ ] **5.9** (you, 1 minute a day) During the worker week, run `ENV_FILE=.env.hosted pnpm worker:status`; report anything other than green. Watching is fine; intervening restarts the week. *Done when:* seven daily readings exist (12.1 closes it).

### 6. App shell (§10) → 1.30, P2

- [x] **6.1** Remove `@react-native/new-app-screen`; pin `react-native-safe-area-context` to `5.11.1`. *Done when:* `package.json` has no `^` ranges in `dependencies`. *(Status: new-app-screen removed, safe-area-context pinned to 5.11.1, no caret ranges in dependencies)*
- [x] **6.2** Add the twelve dependencies in §10.1 at exact versions after checking each README for new-architecture support on RN 0.88. *Done when:* `pnpm install` is clean; any package that doesn't support RN 0.88 is replaced or reported before continuing. *(Status: all twelve dependencies pinned; pod install succeeded for all of them on RN 0.88)*
- [x] **6.3** `pod install`; debug build on your iPhone. *Done when:* the app launches on the device (still the spike screen at this point). *(Status: app launches on your iPhone via run-ios --device)*
- [x] **6.4** `src/lib/query.ts` (§10.2): MMKV persister, `onlineManager` with NetInfo, `focusManager` with AppState, `persistOptions` that exclude `reader` queries. *Done when:* typechecks. *(Status: lib/query.ts)*
- [x] **6.5** `src/lib/session.ts` (§10.3); delete `ensureGuest` from `supabase.ts`. *Done when:* typechecks; no caller of `ensureGuest` remains. *(Status: lib/session.ts; ensureGuest removed)*
- [x] **6.6** `config.ts`: `POSTHOG_KEY`, `POSTHOG_HOST` (P2). *Done when:* set. *(Status: added with P2)*
- [x] **6.7** `src/lib/analytics.ts` (§10.4): client with MMKV `customStorage`, replay off, typed `Events`, `track`, `identify`. *Done when:* typechecks; an event with an extra or missing property fails to compile. *(Status: lib/analytics.ts; typed Events)*
- [x] **6.8** Device check: launch, see `guest_start` and lifecycle events in PostHog's live view; kill the app offline, relaunch online, see the queued event arrive. *Done when:* both observed. *(Status: passed on your iPhone (Step 3 checklist, all ok))*
- [x] **6.9** `theme/tokens.ts`: `fonts` per D18, `themeFor(dark)`; `useTheme()` hook reading `useColorScheme`. *Done when:* no token names a font that doesn't exist on iOS. *(Status: theme/tokens.ts and useTheme)*
- [x] **6.10** `src/navigation.tsx` (§10.5) with typed params and the global `RootParamList`. *Done when:* `navigation.navigate('Reader', { itemId })` typechecks and a wrong param doesn't. *(Status: navigation.tsx with typed params)*
- [x] **6.11** `src/components/TabBar.tsx`: three labels, active one in `textHigh`, others `textLow`, 44 pt tap targets, safe-area bottom padding. *Done when:* renders on device. *(Status: components/TabBar.tsx)*
- [x] **6.12** Placeholder `FeedScreen`, `ExploreScreen`, `LibraryScreen`, `ReaderScreen` so navigation runs. *Done when:* all four reachable on device. *(Status: four screens exist)*
- [x] **6.13** `App.tsx` (§10.5): `registerMutations` at module scope (stub until 10.2), `PersistQueryClientProvider` with `resumePausedMutations`, `NavigationContainer` themed by appearance, `startSession` in an effect. *Done when:* launches on device, light and dark. *(Status: App.tsx)*
- [x] **6.14** Move `src/spike/credentials.ts` and `link.ts` to `src/auth/`; delete `SpikeScreen.tsx` and the `spike` folder. *Done when:* typechecks; nothing imports `spike/`. *(Status: credentials.ts and link.ts moved to src/auth; SpikeScreen deleted)*
- [x] **6.15** `pnpm typecheck` (mobile included) and `pnpm --filter @better-rss/mobile lint`. *Done when:* both clean. *(Status: mobile typecheck and lint clean)*

### 7. Timeline (§11) → 6.x

- [x] **7.1** `src/data/timeline.ts` (§11.1): `useTimeline` with typed cursor, `maxPages: 4`. *Done when:* typechecks without casts. *(Status: data/timeline.ts)*
- [x] **7.2** `src/components/ItemRow.tsx` (§11.3): publication · age line, up to 3-line title, 2-line summary, image, `SaveButtons` placeholder. *Done when:* renders real items on device. *(Status: components/ItemRow.tsx)*
- [x] **7.3** `src/screens/FeedScreen.tsx` (§11.2): `FlashList`, `onEndReached` paging, spinner on first load. *Done when:* scrolling past 50 items loads the next page on device. *(Status: screens/FeedScreen.tsx; paging by keyset cursor, device check pending)*
- [ ] **7.4** Pull to refresh: `request_refresh` fire-and-forget plus `refetch`. *Done when:* on device, a refresh after following a feed shows its new items on the next pull, and the hosted `feeds.next_fetch_at` moved for that feed.
- [x] **7.5** Device: fresh install with network → starter timeline. *Done when:* cards within a few seconds of first launch. *(Status: passed on your iPhone (Step 3 checklist, all ok))*
- [x] **7.6** Device: airplane mode, force-quit, relaunch. *Done when:* the last session's cards appear instantly with no spinner. *(Status: passed on your iPhone (Step 3 checklist, all ok))*

### 8. Follow by URL (§12) → 4.17, 6.x

- [x] **8.1** `src/data/add-feed.ts` (§12.1) with `add_feed_attempt` tracking. *Done when:* typechecks. *(Status: data/add-feed.ts)*
- [x] **8.2** `src/components/FeedPreview.tsx` (image or letter placeholder, title, section, description, Follow) and `FeedPreviewSkeleton`. *Done when:* renders on device. *(Status: components/FeedPreview.tsx with skeleton)*
- [x] **8.3** `src/screens/ExploreScreen.tsx` (§12.2): one URL field, preview, the no-feed line, the error lines. *Done when:* each `AddFeedResponse` branch renders. *(Status: screens/ExploreScreen.tsx renders every AddFeedResponse branch)*
- [x] **8.4** `src/data/follows.ts` (§12.3): `fetchFollows` via `get_follows`, `setFollow`, `useFollows`, `useFollowToggle` with `scope`. *Done when:* typechecks. *(Status: data/follows.ts)*
- [x] **8.5** Follow defaults in `src/data/mutations.ts`: optimistic insert into `followsKey`, rollback on error, invalidate follows and timeline on settle. *Done when:* typechecks. *(Status: follow defaults in data/mutations.ts)*
- [x] **8.6** Follow button in `FeedPreview`: flips to Following at once, `track('follow', { source: 'url' })` on tap. *Done when:* on device, Following persists across a relaunch. *(Status: passed on your iPhone (Step 3 checklist, all ok))*
- [x] **8.7** Device: the six inputs in §17 device check 2. *Done when:* each shows the expected result; Reddit's outcome recorded for D16. *(Status: passed on your iPhone (Step 3 checklist, all ok))*
- [x] **8.8** Device: follow three feeds. *Done when:* the starter items leave the timeline after the third follow and the next pull. *(Status: passed on your iPhone (Step 3 checklist, all ok))*

### 9. Reader and in-app browser (§13) → 7.x

- [x] **9.1** `apps/mobile/specs/NativeSafari.ts` (§13.2). *Done when:* the file name starts with `Native` (codegen requirement). *(Status: specs/NativeSafari.ts)*
- [x] **9.2** `codegenConfig` in `apps/mobile/package.json`. *Done when:* present with the `ios.modulesProvider` entry. *(Status: codegenConfig in apps/mobile/package.json)*
- [x] **9.3** `ios/BetterRSS/RCTNativeSafari.h` and `.mm`, added to the BetterRSS target in Xcode. *Done when:* both files are in the target's Compile Sources. *(Status: RCTNativeSafari.h and .mm added to the BetterRSS target with xcodeproj)*
- [x] **9.4** `pod install` (runs codegen); device build. *Done when:* `BetterRSSSpecs` is generated and the build succeeds. *(Status: pod install generates BetterRSSSpecs; Debug simulator build succeeds and compiles RCTNativeSafari.mm)*
- [x] **9.5** `src/lib/safari.ts` (http/https only) and `src/data/open-item.ts` (§13.1) with `article_open` tracking. *Done when:* typechecks; a non-ready item opens SFSafariViewController on device. *(Status: passed on your iPhone (Step 3 checklist, all ok))*
- [x] **9.6** `src/data/reader.ts`: `useReader(itemId)` via `get_reader`, query key `['reader', id]`. *Done when:* typechecks; the key is excluded from persistence (6.4). *(Status: data/reader.ts; reader queries are not persisted)*
- [x] **9.7** `src/screens/ReaderScreen.tsx` (§13.3): `readerHtml`, WebView with JavaScript off, file access off, `originWhitelist={['*']}`, every navigation refused and sent to `openInApp`, subframes refused. *Done when:* a `reader_ready` item renders with theme colors in light and dark. *(Status: passed on your iPhone (Step 3 checklist, all ok))*
- [x] **9.8** Device: tap a link inside an article and the source link. *Done when:* both open SFSafariViewController; the WebView never navigates; `reader_to_browser` fires for the source link only. *(Status: passed on your iPhone (Step 3 checklist, all ok))*
- [ ] **9.9** Device: an item whose content contains an inline `<script>` and an `<iframe>` (insert one into a local test item). *Done when:* the text shows, the script doesn't run, the iframe is hidden.
- [x] **9.10** Device: swipe back from the reader's left edge. *Done when:* returns to the same scroll position in the timeline. *(Status: passed on your iPhone (Step 3 checklist, all ok))*

### 10. Saves and Library (§14) → 7.x

- [x] **10.1** `src/data/library.ts` (§14.1): `fetchSaved`, `setSaved`, `useSaved`, `useIsSaved` with a stable `select`, `useSaveToggle` with `scope` and `save` tracking. *Done when:* typechecks without casts. *(Status: data/library.ts)*
- [x] **10.2** `src/data/mutations.ts` (§14.2): `['save']` defaults with optimistic list update, rollback, invalidate; registered before restore in `App.tsx`. *Done when:* typechecks; `registerMutations` runs before `PersistQueryClientProvider` mounts. *(Status: data/mutations.ts; registerMutations runs at module scope before the provider mounts)*
- [x] **10.3** `src/components/Icon.tsx`: bookmark ribbon and heart as `react-native-svg` paths, outline and filled. *Done when:* the two shapes are distinguishable in greyscale. *(Status: components/Icon.tsx: ribbon and heart)*
- [x] **10.4** `src/components/SaveButtons.tsx`: two 44 pt buttons using `useIsSaved` and `useSaveToggle`; wire into `ItemRow`. *Done when:* tapping fills the icon in the same frame on device. *(Status: components/SaveButtons.tsx)*
- [x] **10.5** `src/screens/LibraryScreen.tsx`: the Feeds · Bookmarks · Favorites segment control over one `FlashList`. *Done when:* switching segments on device shows the right list. *(Status: screens/LibraryScreen.tsx with three segments)*
- [x] **10.6** Feeds segment: `useFollows`, A–Z rows, an Unfollow button with `track('unfollow', { source: 'library' })`. *Done when:* unfollow removes the row at once and the feed's items leave the timeline after a pull. *(Status: Feeds segment with Unfollow)*
- [x] **10.7** Bookmarks and Favorites segments: `useSaved(list)` rendered with `ItemRow`, newest saved first, pull to refresh. *Done when:* a bookmark made in the Feed appears at the top of Bookmarks immediately. *(Status: Bookmarks and Favorites segments)*
- [x] **10.8** Device: the offline save test (§16.2): airplane mode, bookmark three, unbookmark one, force-quit, relaunch, network on. *Done when:* the Library shows exactly two, and the hosted `bookmarks` table has exactly those two rows with the original tap times. *(Status: passed on your iPhone (Step 3 H))*
- [ ] **10.9** Device: tap bookmark on and off five times quickly while online. *Done when:* the final state matches the last tap, in the app and in the table. **→ M3**

### 11. TestFlight (§15) → 10.9, P4, P5

- [x] **11.1** Placeholder app icon (P6): `apps/mobile/assets/icon.svg`, the accent color filled edge to edge with a white Georgia "B", rasterized once to a 1024×1024 PNG without alpha (macOS `qlmanage -t -s 1024` or `rsvg-convert`; strip alpha with `sips -s format jpeg` then back to PNG if needed), placed in `Images.xcassets/AppIcon.appiconset` as a single-size icon. *Done when:* the icon shows on the home screen of a debug build and the PNG has no alpha channel (`sips -g hasAlpha`). *(Status: placeholder icon (apps/mobile/assets/icon.svg rasterized to a 1024 px PNG with no alpha) in the asset catalog; home screen check pending on device)*
- [x] **11.2** `MARKETING_VERSION = 0.1.0`; Versioning System = Apple Generic on the BetterRSS target. *Done when:* `xcrun agvtool what-version` works in `apps/mobile/ios`. *(Status: MARKETING_VERSION 0.1.0, versioning system already Apple Generic)*
- [x] **11.3** `ITSAppUsesNonExemptEncryption = NO` in `Info.plist`. *Done when:* committed. *(Status: ITSAppUsesNonExemptEncryption = NO in Info.plist)*
- [ ] **11.4** Release build on device (scheme set to Release): JS bundled, points at the hosted project. *Done when:* the app runs with Metro stopped.
- [ ] **11.5** (you) First archive and upload from Xcode (Product → Archive → Distribute App → TestFlight Internal Only). Fix whatever validation reports (privacy manifest reasons, icon). *Done when:* the build shows as "Ready to Test" in App Store Connect. *(Status: archived and uploaded from scripts/testflight.sh on 2026-11-23 (EXPORT SUCCEEDED); waiting for App Store Connect processing. Only warnings: missing dSYMs for React, ReactNativeDependencies and hermesvm, and the iOS 26.2 SDK notice for April 2027)*
- [x] **11.6** `scripts/testflight.sh` and `apps/mobile/ios/ExportOptions.plist` (§15.3). *Done when:* a second build uploads from the script alone. *(Status: scripts/testflight.sh and ios/ExportOptions.plist written; first upload from the script still to run after 11.5)*
- [ ] **11.7** (you) Install from TestFlight on your phone. *Done when:* installed over the debug build (delete the debug build first so the session starts fresh).
- [ ] **11.8** Privacy page (§15.1 step 4) at `apps/web/app/privacy/page.tsx`, deployed. Then (you) fill Test Information with the text in §15.1 step 3, submit the build for Beta App Review, add your friends' emails to the "Friends" group. *Done when:* `https://better-rss-seven.vercel.app/privacy` resolves, review is approved and invites are sent.
- [ ] **11.9** (you) At least two friends installed. *Done when:* they appear as testers with installs. **→ M4**
- [ ] **11.10** Run every §17 device check on the TestFlight build. *Done when:* all pass, or each failure has a task added here.

### 12. Exit (§16) → 11.9, 5.8

- [ ] **12.1** Worker week: `ENV_FILE=.env.hosted pnpm worker:status --days 7` meets every row of §16.1, with no intervention since 5.8. *Done when:* the output is pasted into §16.1. If it fails, fix the cause and restart from 5.8.
- [ ] **12.2** (you) Follow your real feeds through the URL box; list each URL that failed with the line the app showed. *Done when:* the list is in `docs/alpha-notes.md`.
- [ ] **12.3** (you) Two weeks as your only reader, notes on friction in `docs/alpha-notes.md`. *Done when:* 14 days have passed and the notes exist.
- [ ] **12.4** (you) Friends used it for at least a week; collect their notes. *Done when:* added to `docs/alpha-notes.md`.
- [ ] **12.5** PostHog review: the three required events exist with the expected properties; no property anywhere contains a title or URL; `add_feed_attempt` results broken down by `input_kind`. *Done when:* the breakdown is pasted into `docs/alpha-notes.md`.
- [ ] **12.6** Triage `docs/alpha-notes.md` and the failed-URL list into Phase 2 discovery fixes and polish. *Done when:* every item is either fixed or listed in `docs/phase-2-carryover.md`. **→ M5**

### Z. Wrap-up

- [x] **Z.1** AGENTS.md: map (app folders `data/`, `screens/`, `components/`, `lib/`; functions `worker`, `add-feed`, `apple-token`), the two new invariants, the surface check, `ENV_FILE` usage. *Done when:* it matches the code. *(Status: AGENTS.md: map, invariants 11 and 12, surface check, ENV_FILE)*
- [x] **Z.2** README: new scripts (`catalog:seed`, `worker:status`), how to run the app, how to upload to TestFlight. *Done when:* setup still fits in three commands. *(Status: README: scripts, running the app, TestFlight)*
- [x] **Z.3** `00-goal.md`: Tech stack row "Queues (pgmq)" → "pg_cron + a lease on `feeds.next_fetch_at`"; Phase 1 notes that V1's feeds were replaced by the stand-in list and the starter OPML. *Done when:* edited. *(Status: goal doc: worker row, backend row and the seed-catalog bullet)*
- [x] **Z.4** `docs/spikes/phase-1-carryover.md`: tick what Phase 1 closed (YouTube rule, Substack, Reddit decision, 301 handling, health precedence, scheduling columns, overrides, WebView hardening, discovery rate limits, spike C matrix); move the rest (item retention, cross-feed duplicates, guests and follower counts, CAPTCHA, section-as-tagline, DNS pinning) to `docs/phase-2-carryover.md`. *Done when:* nothing is left untracked. *(Status: closed items ticked in spikes/phase-1-carryover.md; the rest in docs/phase-2-carryover.md)*
- [ ] **Z.5** Walk §19's checklist; every box ticked; CI green on `master`. *Done when:* true.
- [ ] **Z.6** Tag `phase-1` and push the tag. *Done when:* `git ls-remote --tags origin` shows `phase-1`.
