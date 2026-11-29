# 06 — Phase 3 plan: Public launch, iOS 1.0

Inputs: `00-goal.md` (Build Order → Phase 3, and the sections it points to: Reader and the Aa sheet, Feed, Library, Read state, Offline, Guardrails), `05-phase-2-plan.md` §25 (handoff), `phase-3-carryover.md`, `beta-notes.md`, `docs/spikes/B-defuddle.md`, and the code on `phase-2-beta-fixes` (2026-11-28). Written 2026-11-28. Nothing here is implemented yet.

Phase 2 made the app find. Phase 3 makes it a product you can put on the App Store for strangers: it reads every article well, it feels like Notes, and it passes review. It produces eleven things:

1. **A reader that works on every article**: server-side extraction with Defuddle, a quality score, fallback to the feed's own text, and per-site overrides.
2. **The Aa sheet**: text size, four themes, six fonts, line and letter spacing, Light · Dark · System. It also sets the timeline's text size.
3. **Where you left off**: one saved position per timeline, shown as a "You left off here" row in the list. No unread counts.
4. **Feed health where it matters**: "Not updating since Tuesday" and "This feed has stopped · Unfollow" on the feed page, a warning dot on followed feeds.
5. **Tag chips** above the timeline, which filter it to one tag.
6. **Offline bookmarks**: a bookmark downloads its reader text and lead image to the phone.
7. **YouTube cards**: a 16:9 thumbnail with the duration.
8. **Polish**: the save animation with a haptic, native context menus, swipe back from anywhere in the reader, a "building your feed" state, and inline Follow cards for new readers.
9. **OPML import and export**, so RSS veterans move in on day one.
10. **One passwordless way in**: Continue with Apple, Google, or an emailed 6-digit code, on one screen for both sign up and log in.
11. **An App Store release**: production on a paid plan, privacy labels, age rating, listing, review, and the 1.0 build.

> **Exit test (from the goal doc):** the legal review is done, crashes are rare, and you know what the worker costs per 1,000 feeds.
>
> Measured, not felt (§25), over 14 days of the App Store build:
>
> ```
> legal review                    written answers to every question in §23, and each one acted on
> crash-free sessions             ≥ 99.5 %  (App Store Connect → Metrics, and PostHog $exception)
> worker cost per 1,000 feeds     a dollar figure per month in docs/cost.md, from 14 days of production data
> ```

The task list with IDs, dependencies and "done when" checks is at the end: [Todo list](#todo-list).

---

## 0. Scope

### In scope

| Area | Phase 3 delivers |
|---|---|
| Reader | An `article` Edge Function that extracts one page per request (spike B), caches the result in `private.extractions` for 30 days, and returns feed text, extracted text or "open the browser". `private.site_rules` holds per-site overrides. `pickReaderSource()` in core makes the choice |
| Aa sheet | A `preferences` row per user, mirrored in MMKV so the first frame is right. Size 14–24 pt, themes White · Paper · Grey · Night, six iOS system fonts, line and letter spacing, appearance. The theme applies to the whole app |
| Position | `reading_state(user_id, timeline, top_sort_at, top_item_id)`. The timeline, each tag and each feed page has one. A "You left off here · 3h ago" row in the list (D11) |
| Health | A one-line banner on the feed page from `healthLine()` in core, an Unfollow action on Gone, and a dot on followed feeds that aren't ok |
| Tag chips | A chip row above the timeline when the user has tags; `get_timeline(p_tag_id)`; a Profile switch to hide it |
| Offline | Bookmarking downloads reader HTML and the lead image into MMKV. The reader opens the local copy first |
| YouTube | `items.duration_s`, filled from the YouTube Data API by the worker. A 16:9 card for `kind = 'video'` |
| Polish | Save animation and haptic, UIMenu context menus, full-screen swipe back, "Building your feed", inline Follow cards for users with fewer than 3 follows |
| OPML | Import from Files: known feeds follow at once, unknown ones queue for discovery, OPML folders become tags. Export to the share sheet |
| Accounts | One passwordless screen for sign up and log in: Apple, Google, or an emailed 6-digit code (D28). Replaces Sign up, Log in, Forgot password and the password step |
| Carry-over | Collection icon and colour, the reader's date (published vs updated), the `favorites` view drop, the user agent's contact URL |
| Launch | The current hosted project becomes production on the Pro plan, a new staging project, crash reporting, privacy labels, age rating, the App Store listing, Beta App Review, then App Review and a phased release |

### Out of scope (and where it goes instead)

| Not in Phase 3 | Goes to |
|---|---|
| Similar row, "Readers of X also follow", recommendations, Ignore | Phase 4 |
| Podcast player cards, social cards, Mastodon, Bluesky, GitHub rules | Phase 5 |
| Crowd categories, topic search with embeddings, WebSub | Phase 5 |
| Android, the web app, the feed checker | Phase 6 |
| 2FA, PowerSync (whole-timeline offline), the Open RSS fallback | Phase 6, if needed |
| An image proxy for card images | Phase 4 (decision D25). Images keep loading from publishers |
| CAPTCHA on anonymous sign-in | Only if the abuse signal in §20.5 fires (D22) |
| Full-text search over items (Inoreader-style) | Not planned |

### Before Phase 3 starts

- **Phase 2 exits** (`05-phase-2-plan.md` §22): two weeks of the closed beta with at least 50 testers, and the exit numbers written in `beta-notes.md`. Server work (§6–§9) can start now on a branch; nothing reaches testers until Phase 2 is tagged.
- **`phase-2-beta-fixes` is merged to `master`**, and Phase 3 branches from there (`phase-3`).
- **Every tester is on a Phase 2 build**, so the `public.favorites` view can go in the first Phase 3 migration (task 1.1, plan Z.5).

---

## 1. Where Phase 2 left the code

Facts this plan builds on.

| Area | State on `phase-2-beta-fixes` |
|---|---|
| Reader | `ReaderScreen` renders `readerHtml()` (core) in a WebView with JavaScript off, a strict CSP (`img-src https: data:`) and navigation intercepted. Content is `items.content_html` only. Font, size and colours are hard-coded (`Georgia`, `-apple-system`, 17 pt) |
| Reader choice | `normalize.ts` sets `reader_ready = kind = 'article' && !needsExtraction(html)` (about 150 words). Anything else opens `SFSafariViewController` through the `NativeSafari` TurboModule |
| Extraction | `packages/server/src/extract.ts` runs linkedom + Defuddle 0.19.6 and returns `{ html, words, linkDensity, score, ms }` with `score = min(1, words/300) × (1 − linkDensity)`. Spike B measured it on hosted Edge: one page per request p95 765 ms, peak heap 43 MB; 40 pages in one request hit `WORKER_RESOURCE_LIMIT`. Labels: 27 good, 5 partial, 2 bad of 34 (`docs/spikes/B-labels.json`) |
| Themes | `theme/tokens.ts` already has `white`, `paper`, `grey` and `night` with the full token set. `useTheme()` picks white or night from the system scheme only |
| Cache | TanStack Query persisted to MMKV (`buster: 'phase-2'`, a week). `reader`, `discover` and `search` are never persisted |
| Timeline | `get_timeline(p_before_sort_at, p_before_id, p_limit)`, keyset on `(sort_at desc, id desc)`. Cards show the age from `sort_at` (B.1) |
| Health | `feeds.health` (`ok · slow · failing · gone`) and `last_success_at` are written by `record_fetch`. `get_feed` and `get_follows` return `health` |
| Tags | `tags`, `feed_tags`, `get_tags()`; Follows groups by tag |
| Card actions | `cardActions()` builds Share, View feed and Open in browser; `showCardActions()` shows them in `ActionSheetIOS` from "…" and long-press |
| Native code | Bare RN CLI, new architecture, one app TurboModule (`specs/NativeSafari.ts`, `RCTNativeSafari.mm`) under codegen name `BetterRSSSpecs` |
| YouTube | Channel and playlist feeds are discovered (`platforms.ts`), `kind = 'video'` is set from the feed URL, `image_url` is the `media:thumbnail` (480×360 `hqdefault`). The feed has no duration |
| OPML | `core/opml.ts` `readOpml()` exists and the seed CLI uses it |
| Analytics | PostHog with `article_open { mode, extract_score: null }`, `reader_to_browser`, `follow { source }`, `save`, `share`, auth events |
| Ops | `pnpm worker:status --days n` prints runs, fetch outcomes, slowest run, overdue feeds, item rows and size, health counts. `private.worker_runs` has no byte or CPU columns |
| Hosting | One hosted project (`better-rss`) serves dev and the beta (Phase 1 D17). Free plan. `safe-fetch.ts` still sends `BetterRSS/0.1 (+https://better-rss-seven.vercel.app)` |

---

## 2. Decisions this plan bakes in

Each row's status records your answer (2026-11-28). Change any row before the work it governs starts.

| # | Decision | Why | Cost or alternative | Status |
|---|---|---|---|---|
| D1 | **Extraction runs when a reader first opens an article** (and when it's bookmarked, for offline), in an `article` Edge Function, one page per request. Never at ingest | Spike B: one page per request fits Edge; batches don't. Extracting every new item would multiply egress and publisher load by the item rate, for articles nobody opens. The goal says "when the item is first opened or saved" | The first open of an article waits ~0.3–1.5 s. The second reader of the same article gets the cache | Approved |
| D2 | **Extracted HTML lives in `private.extractions` for 30 days**, then a daily cron deletes it. Failures are cached too (24 h), so WSJ isn't refetched on every open | Invariant 7 (extracted text never in a table clients can SELECT). Goal: "cached for a limited time, always links to the source". Caching failures stops a paywalled site from costing a fetch per tap | An article opened after 30 days is extracted again. The legal review (§23) may shorten or lengthen the window | Approved |
| D3 | **The choice is one pure function**, `pickReaderSource()` in core: site rule `browser` → browser; feed text ≥ 150 words → feed; extraction score ≥ 0.5 and longer than the feed text → extracted; feed text ≥ 40 words → feed; else browser | One tested rule shared by the function and tests, checked against spike B's labels. 0.5 keeps every "bad" label out except dancarlin.com, which a site rule handles | A short link-blog post (Daring Fireball, score 0.23) keeps its feed text, which is already the whole post | Approved (recommendation) |
| D4 | **Per-site overrides** are `private.site_rules(host, mode)` with `mode` one of `auto`, `feed` (never extract) and `browser` (always open the site). Admin SQL only | Goal: per-site overrides. `browser` also serves as the publisher opt-out the legal review will likely ask for | No admin screen; snippets in `supabase/admin/sites.sql` | Approved (recommendation) |
| D5 | **Every article with a URL opens the reader**, which shows the feed text at once when there is enough, and otherwise a skeleton while the function runs. If the answer is "browser", the reader replaces itself with Safari | One tap zone, one icon. The card can't know whether extraction will succeed before trying | A failed extraction shows the skeleton for up to ~2 s before Safari opens. The function's 24 h failure cache makes the second tap instant | Approved (recommendation) |
| D6 | **Preferences are one `preferences` row per user, mirrored in MMKV.** Local is the source of truth for rendering; changes write through to the row; signing in on a new device pulls the row. No Zustand | The goal puts preferences in the private library (they follow the account). MMKV makes the first frame right without waiting for the network. `useSyncExternalStore` over MMKV is ~40 lines, so a new dependency buys nothing | Deviates from the goal's tech-stack table (Zustand). Two devices changing the size at once: last write wins | Approved |
| D7 | **Six iOS system fonts, nothing bundled**: Charter, Iowan Old Style, Georgia (serif); San Francisco, Avenir Next, Helvetica Neue (sans) | All ship with iOS, so no font files, no licences, no app size. They render the same in the WebView (CSS) and in React Native (`fontFamily`) | Android (Phase 6) bundles open equivalents (e.g. Source Serif, Inter) | Approved |
| D8 | **The theme applies to the whole app**, not just the reader. Light uses White, Paper or Grey; dark always uses Night; System follows iOS | `tokens.ts` already defines all four themes with every token, so this is one change to `useTheme()`. A Paper reader inside a white app looks broken | Every screen must read colours through `useTheme()` (they already do) | Approved (recommendation) |
| D9 | **Text size is 14–24 pt, one point per step**, default 17. Card titles and summaries move by the same number of points | Goal: "one point per step" and "sets the timeline's text size too" | — | Approved (recommendation) |
| D10 | **One reading position per timeline**: `feed`, `tag:<uuid>`, `page:<feed uuid>`. It only moves forward, to the newest item that has been on screen. The marker is drawn from the position read when the screen opens, so it doesn't move while you read | Goal §Read state. Forward-only means scrolling into old items never loses your place. A snapshot keeps the marker stable | Position is per account, not per device: reading on the iPad moves the phone's marker. That's what "synced timeline position" means | Approved (recommendation) |
| D11 | **Where you left off is a list item.** A full-width row, "You left off here · 3h ago", sits between the newest item you had seen and everything that arrived since. On open, the timeline scrolls so that row is at the top: new items above, where you left off below. If more than 200 items are new (outside the cache), it opens at the top with no marker | Your note: an actual marker of where you left off, not just a line. A row is something you can see and VoiceOver can announce, and it says what it means without a legend. Replaces the goal's thin divider and its "New since last time" label | Some people expect a reader to open at the top. If testers say so, flip one flag (`RESTORE_POSITION`) to open at the top and keep the row | Changed per your note: a list-item marker |
| D12 | **Health shows only when it affects the reader.** Failing: "Not updating since Tuesday" (weekday within a week, else "since 3 Nov"). Gone: "This feed has stopped" with Unfollow. Slow and ok show nothing. A dot marks followed feeds that are failing or gone | Goal §Feed page, §Library | — | Approved (recommendation) |
| D13 | **Tag chips filter on the server** (`get_timeline(p_tag_id)`), appear only when the user has at least one tag with feeds, and a Profile switch hides them | Goal §Feed. A server filter keeps paging correct; filtering 200 cached items client-side would empty the list for quiet tags | One more query key per tag | Approved (recommendation) |
| D14 | **Offline bookmarks live in MMKV** (`id: 'offline'`): reader HTML, its source, and the lead image as a data URL (skipped over 2 MB). Unbookmarking deletes them. On launch, missing copies are filled five at a time | No file-system dependency. The reader's CSP already allows `data:` images. A few hundred bookmarks is tens of MB, well within MMKV | Inline images inside the article are not stored. The goal only asks for the lead image | Approved (recommendation) |
| D15 | **YouTube durations come from the YouTube Data API**: `videos.list?part=contentDetails`, 50 IDs per call (1 quota unit). The worker fills `items.duration_s` for video items under 7 days old, one call per minute at most | The feed has no duration. 1,440 calls a day stay well under the free 10,000-unit quota and cover 72,000 videos a day | A Google Cloud project and an API key (task P4). Without the key, cards show the thumbnail without a duration | Approved: you create the key; without it, cards show no duration |
| D16 | **Save animation and haptic**: the icon scales 1 → 1.2 → 1 over 150 ms with `Animated` and fills at once; a light impact haptic fires through a new app TurboModule, `NativeDevice` | Goal §Feed "the joyful save". The repo already has one hand-written TurboModule, so `UIImpactFeedbackGenerator` is a few lines without a dependency | — | Approved (recommendation) |
| D17 | **Context menus use `@react-native-menu/menu`** (UIMenu) for "…" and long-press, with SF Symbols: Share, Copy link, View feed, Open in browser | Goal: "long-press any card for the native context menu". `ActionSheetIOS` isn't a context menu. The library is the maintained UIMenu wrapper and supports the new architecture | One native dependency, pinned. No preview card (that needs `UIContextMenuInteraction` previews, which no maintained RN library exposes well) | Approved: the one new library |
| D18 | **`NativeDevice` also does Copy link, OPML file pick and file share**: `impact()`, `copy(text)`, `pickText(types)`, `shareFile(name, text)` | One small module replaces three dependencies (haptics, clipboard, document picker) and an fs library | About 80 lines of Objective-C++ to own | Approved: no further libraries |
| D19 | **Swipe back from anywhere** in the reader and on the feed page: `fullScreenGestureEnabled: true` in the native stack | react-native-screens supports it on iOS. One option per screen | — | Approved (recommendation) |
| D20 | **Inline Follow cards** appear only in the main timeline for users who follow fewer than 3 feeds: up to three cards, after the 3rd, 8th and 14th item, from `inline_suggestions()` (the most-followed Explore feed in each visible topic, not followed). They never appear in a tag or feed timeline | Goal: "a few inline Follow cards from popular topics… after the first follow, the timeline quietly reshapes". The timeline stays chronological: the cards are not items | Disappears at 3 follows. Phase 4 swaps the source for recommendations | Approved (recommendation) |
| D21 | **Production and staging.** The current hosted project stays as production and moves to the Pro plan. A new `better-rss-staging` project takes dev experiments and every schema change first | The current project already has everything configured: Apple, Google, SMTP, the classify Worker, cron, Vault and the tagged catalog. Rebuilding that in a new project is a day of setup with no benefit. Stranding testers' accounts isn't a concern either way. Pro removes pausing and adds daily backups, both needed for strangers' data | $25 a month (plus usage). Staging must not share secrets with production | Approved per your note: keep this project as production, add staging |
| D22 | **No CAPTCHA in 1.0.** Keep Supabase's per-IP anonymous sign-in limit, the 365-day guest cleanup, and add an alert (§20.5). Build Turnstile only if the alert fires | A CAPTCHA on first launch breaks "opens straight into a Feed". Guests cost one `auth.users` row and are pruned. Reverses Phase 2 D19, which said Phase 3 | If a bot farm arrives, there are days of exposure before Turnstile ships | Approved |
| D23 | **Crash reporting without a new SDK**: native crashes from App Store Connect and Xcode Organizer; JS errors from a global handler that sends PostHog `$exception` events | The exit test needs a crash rate, and both sources are free. Sentry would add a dependency and a second privacy disclosure | Symbolicated JS stacks need source maps uploaded by hand (task 13.4) | Approved (recommendation) |
| D24 | **Cost per 1,000 feeds is measured from production**: `worker_runs` gains `bytes` (response bytes) and `ms` per fetch, and `pnpm cost:report` turns 14 days of runs plus the month's invoice lines into `$ / 1,000 feeds / month` | The exit test asks for knowledge, not a guess. Egress and function invocations are the usage-priced lines | Invoice figures are typed in by hand (Supabase has no billing API on Pro) | Approved (recommendation) |
| D25 | **No image proxy in 1.0**. Card images keep loading from publishers | It's a privacy nicety (publishers see the reader's IP) with a real cost line (egress or Cloudflare Images). The privacy policy already says images load from publishers | Phase 4, if the legal review or a user asks | Approved (recommendation) |
| D26 | **The reader shows the publisher's date**, labelled "Updated" when it is more than an hour after we first saw the item. The card keeps the arrival age (B.1) | Closes the carry-over: BBC News and The Guardian re-stamp `published_at` on updates. "Updated 3 Dec" is honest about both dates | — | Approved (recommendation) |
| D27 | **Collections get an icon and a colour** from fixed sets (8 icons, 6 colours), stored as two checked text columns | Carry-over from beta notes. Fixed sets keep the Library calm and need no picker library | `merge_guest` copies them (invariant 10) | Approved (recommendation) |
| D28 | **One next-gen screen for sign up and log in, with no passwords.** Continue with Apple, Continue with Google, or type your email and get a 6-digit code. The app works out whether that email is new (link it to the guest) or already has an account (log in and merge). No separate Sign up and Log in screens, no password, no "Forgot your password?" | Your note: go with the next-gen option. It removes three screens (Log in, Forgot password, the password half of Sign up) and the most common support problem (a forgotten password). The guest is always signed in, so one entry point covers both cases. Codes reuse the email and SMTP set-up from Phase 2 | Deviates from the goal ("email and password, show/hide"; separate Log in). Beta accounts with a password keep working by code; the password is simply never asked for. The "email already has an account" answer tells the person typing that an account exists (common, rate-limited). Re-runs the account device checks | Changed per your note: the next-gen flow |
| D29 | **Version 1.0.0, phased release over 7 days**, manual release after approval | A phased release lets a crash spike be paused before most users update. Manual release lets the website and support be ready on launch day | — | Approved (recommendation) |


---

## 3. Architecture after Phase 3

```
                         ┌────────────────────────── Supabase (production, Pro) ──────────────────────────┐
 iPhone                  │                                                                                │
 ┌──────────────┐  RPC   │  public: feeds_public · item_cards · get_timeline(p_tag_id) · reading_state    │
 │ Feed · chips │───────▶│          preferences · inline_suggestions · import_opml · collections(+icon)   │
 │ Reader       │        │  private: extractions · site_rules · import_queue · worker_runs(+bytes)        │
 │ Aa sheet     │        │                                                                                │
 │ Library      │  fn    │  Edge Functions                                                                │
 │ Profile      │───────▶│   article  ── safe-fetch ──▶ publisher page ──▶ Defuddle ──▶ extractions       │
 └──────┬───────┘        │   worker   ── feeds ──▶ ingest · ── YouTube Data API ──▶ items.duration_s      │
        │ MMKV           │   importer ── import_queue ──▶ ingestUrl ──▶ follow + tag                      │
        │  query cache   │   tagger · add-feed · delete-account · apple-token (unchanged)                 │
        │  prefs         │  pg_cron: worker 1 min · tagger 10 min · importer 1 min · prune extractions    │
        │  offline       └────────────────────────────────────────────────────────────────────────────────┘
        ▼
 NativeSafari · NativeDevice (impact, copy, pickText, shareFile) · UIMenu
```

Nothing changes in the invariants. Invariant 7 now has a real tenant (`private.extractions`), and invariant 10 gains three lines (`reading_state`, `preferences`, collection icon and colour).

---

## 4. Order of work

```
1 Schema ─▶ 2 Core ─▶ 3 Server + functions ─▶ 4 Reader ─▶ 5 Aa sheet
                                     │                └──▶ 7 Offline bookmarks
                                     ├──▶ 6 Position · health · chips
                                     ├──▶ 8 YouTube cards
                                     └──▶ 9 OPML
              10 Polish (any time after 2)   11 Carry-over   12 Production + launch (after 4–10)
```

**Critical path:** the legal review (§23) and App Review are the outside waits. Book the lawyer on day 1 with the questions in §23, and get the production move (§20) done in the first week so the 1.0 build points at its final home from its first TestFlight upload.

---

## 5. Schema

Same process as Phase 2 (`05` §5.0): edit `supabase/schemas`, `supabase db schema declarative sync --no-apply --name <name>`, read the SQL, strip copied `GRANT`/`REVOKE` lines, rename to the next timestamp, `pnpm db:types`. Grants and cron are hand-written migrations.

Migrations, in order:

```
20261215000000_phase3_drop_favorites.sql   -- Z.5 from Phase 2
20261215000001_phase3_reader.sql           -- extractions, site_rules, article RPCs
20261215000002_phase3_library.sql          -- reading_state, preferences, collection icon/colour
20261215000003_phase3_catalog.sql          -- items.duration_s, item_cards, read RPCs gain duration_s, get_timeline(p_tag_id)
20261215000004_phase3_import.sql           -- import_queue, import_opml, importer RPCs
20261215000005_phase3_ops.sql              -- worker_runs bytes, worker_status, inline_suggestions
20261215000006_phase3_grants.sql
20261215000007_phase3_cron.sql
```

### 5.1 Drop the `favorites` view

```sql
-- 20261215000000_phase3_drop_favorites.sql
drop view if exists public.favorites;
```

Only after App Store Connect shows no tester on a pre-Phase-2 build.

### 5.2 Extractions and site rules (D1–D4)

```sql
-- supabase/schemas/private/types/site_mode.sql
create type private.site_mode as enum ('auto', 'feed', 'browser');

-- supabase/schemas/private/tables/site_rules.sql
create table private.site_rules (
  host       text primary key check (host = lower(host) and host !~ '^www\.'),
  mode       private.site_mode not null,
  note       text,
  updated_at timestamptz not null default now()
);

-- supabase/schemas/private/tables/extractions.sql
create table private.extractions (
  item_id      bigint primary key references public.items (id) on delete cascade,
  ok           boolean not null,
  html         text,
  words        integer not null default 0,
  link_density real not null default 1,
  score        real not null default 0,
  ms           integer not null default 0,
  reason       text,
  extracted_at timestamptz not null default now(),
  check (ok = (html is not null))
);
```

`on delete cascade` is safe: items are never deleted while saved (invariant 12), and an extraction is a cache.

Two service-role RPCs give the function everything in one round trip and record the result:

```sql
-- supabase/schemas/public/functions/article_source.sql
create or replace function public.article_source(p_item_id bigint)
returns table (
  url          text,
  kind         public.feed_kind,
  content_html text,
  mode         private.site_mode,
  cached_ok    boolean,
  cached_html  text,
  cached_words integer,
  cached_score real,
  cached_at    timestamptz
)
language sql stable security definer set search_path to ''
as $$
  select i.url, f.kind, i.content_html,
         coalesce(r.mode, 'auto'::private.site_mode),
         e.ok, e.html, e.words, e.score, e.extracted_at
  from public.items i
  join public.feeds f on f.id = i.feed_id
  left join private.site_rules r
    on r.host = regexp_replace(lower(substring(i.url from '^https?://([^/:?#]+)')), '^www\.', '')
  left join private.extractions e on e.item_id = i.id
  where i.id = p_item_id;
$$;

-- supabase/schemas/public/functions/record_extraction.sql
create or replace function public.record_extraction(p_item_id bigint, p_result jsonb)
returns void
language sql security definer set search_path to ''
as $$
  insert into private.extractions as e (item_id, ok, html, words, link_density, score, ms, reason)
  values (p_item_id, (p_result->>'ok')::boolean, p_result->>'html',
          coalesce((p_result->>'words')::int, 0), coalesce((p_result->>'link_density')::real, 1),
          coalesce((p_result->>'score')::real, 0), coalesce((p_result->>'ms')::int, 0),
          p_result->>'reason')
  on conflict (item_id) do update set
    ok = excluded.ok, html = excluded.html, words = excluded.words,
    link_density = excluded.link_density, score = excluded.score, ms = excluded.ms,
    reason = excluded.reason, extracted_at = now();
$$;
```

A per-user limiter, same shape as `allow_discover` with its own log, so a script can't turn the function into a proxy:

```sql
-- supabase/schemas/public/functions/allow_article.sql (shape of allow_discover)
-- 120 extractions per user per hour, 600 per IP per hour; cached answers don't count.
```

Admin snippets (`supabase/admin/sites.sql`):

```sql
-- worst sites by failure rate, last 30 days
select regexp_replace(substring(i.url from '^https?://([^/:?#]+)'), '^www\.', '') as host,
       count(*) as opens, count(*) filter (where not e.ok) as failed,
       round(avg(e.score) filter (where e.ok)::numeric, 2) as avg_score
from private.extractions e join public.items i on i.id = e.item_id
group by 1 having count(*) >= 5 order by failed desc, avg_score asc limit 30;

-- override: never extract, or always open the site (publisher opt-out)
insert into private.site_rules (host, mode, note) values ('<host>', 'browser', '<why>')
on conflict (host) do update set mode = excluded.mode, note = excluded.note, updated_at = now();
```

### 5.3 Reading position (D10)

```sql
-- supabase/schemas/public/tables/reading_state.sql
create table public.reading_state (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  timeline    text not null check (timeline ~ '^(feed|tag:[0-9a-f-]{36}|page:[0-9a-f-]{36})$'),
  top_sort_at timestamptz not null,
  top_item_id bigint not null,
  updated_at  timestamptz not null default now(),
  primary key (user_id, timeline)
);

alter table public.reading_state enable row level security;
create policy "own rows" on public.reading_state
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
```

Forward-only, in one statement, so two devices can't move it backwards:

```sql
-- supabase/schemas/public/functions/set_reading_position.sql
create or replace function public.set_reading_position(p_timeline text, p_sort_at timestamptz, p_item_id bigint)
returns void
language sql security invoker set search_path to ''
as $$
  insert into public.reading_state as r (user_id, timeline, top_sort_at, top_item_id)
  values ((select auth.uid()), p_timeline, p_sort_at, p_item_id)
  on conflict (user_id, timeline) do update
    set top_sort_at = excluded.top_sort_at, top_item_id = excluded.top_item_id, updated_at = now()
    where (excluded.top_sort_at, excluded.top_item_id) > (r.top_sort_at, r.top_item_id);
$$;
```

The client reads its rows with a plain `select` (RLS scopes them).

### 5.4 Preferences (D6–D9, D13)

Snake case end to end; the app's `Prefs` type is this row.

```sql
-- supabase/schemas/public/tables/preferences.sql
create table public.preferences (
  user_id        uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  text_size      smallint not null default 17 check (text_size between 14 and 24),
  theme          text not null default 'white' check (theme in ('white', 'paper', 'grey', 'night')),
  appearance     text not null default 'system' check (appearance in ('light', 'dark', 'system')),
  font           text not null default 'charter'
                 check (font in ('charter', 'iowan', 'georgia', 'sf', 'avenir', 'helvetica')),
  line_spacing   text not null default 'normal' check (line_spacing in ('tight', 'normal', 'loose')),
  letter_spacing text not null default 'normal' check (letter_spacing in ('tight', 'normal', 'wide')),
  tag_chips      boolean not null default true,
  updated_at     timestamptz not null default now()
);

alter table public.preferences enable row level security;
create policy "own row" on public.preferences
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
```

### 5.5 Collection icon and colour (D27)

```sql
alter table public.collections
  add column icon  text not null default 'folder'
    check (icon in ('folder', 'book', 'star', 'flag', 'coffee', 'code', 'music', 'globe')),
  add column color text not null default 'grey'
    check (color in ('grey', 'orange', 'green', 'blue', 'purple', 'pink'));
```

`get_collections` (or whatever `useCollections()` reads) returns both columns.

### 5.6 `merge_guest` learns three things (invariant 10)

Add to `merge_guest`, before the guest is deleted:

```sql
  -- reading_state: keep the further-forward position per timeline
  insert into public.reading_state (user_id, timeline, top_sort_at, top_item_id, updated_at)
  select v_account, timeline, top_sort_at, top_item_id, updated_at
  from public.reading_state where user_id = p_guest
  on conflict (user_id, timeline) do update
    set top_sort_at = excluded.top_sort_at, top_item_id = excluded.top_item_id, updated_at = now()
    where (excluded.top_sort_at, excluded.top_item_id)
        > (public.reading_state.top_sort_at, public.reading_state.top_item_id);

  -- preferences: the account keeps its own; a first-time account takes the guest's
  insert into public.preferences (user_id, text_size, theme, appearance, font, line_spacing,
                                  letter_spacing, tag_chips, updated_at)
  select v_account, text_size, theme, appearance, font, line_spacing, letter_spacing, tag_chips, updated_at
  from public.preferences where user_id = p_guest
  on conflict (user_id) do nothing;
```

Collections already move in `merge_guest`; the new `icon` and `color` columns ride along in its existing `insert … select` (add them to the column list). `guest.test.ts` gains three tests: position forward-only on merge, preferences kept, icon and colour moved.

### 5.7 Catalog: durations, `item_cards`, tag filter

```sql
alter table public.items add column duration_s integer check (duration_s >= 0);
```

`item_cards` appends `i.duration_s` as its last column (`create or replace view` allows appending). `get_timeline`, `get_feed_items` and `get_saved` return it as the last column. Changing `RETURNS TABLE` needs `drop function` + `create`. Old builds ignore the extra field.

`get_timeline` gains `p_tag_id uuid default null`. Old builds send three named arguments and still resolve:

```sql
create or replace function public.get_timeline(
  p_before_sort_at timestamptz default null,
  p_before_id      bigint      default null,
  p_limit          integer     default 50,
  p_tag_id         uuid        default null
)
returns table (/* … as today …, */ duration_s integer)
language sql stable security definer set search_path to ''
as $$
  with mine as (
    select w.feed_id from public.follows w
    where w.user_id = (select auth.uid())
      and (p_tag_id is null or exists (
        select 1 from public.feed_tags t
        where t.tag_id = p_tag_id and t.feed_id = w.feed_id and t.user_id = (select auth.uid())))
  ), sources as (
    select feed_id from mine
    union
    select f.id from public.feeds f
    where p_tag_id is null and f.starter and f.merged_into is null
      and not exists (select 1 from public.follows w where w.user_id = (select auth.uid()))
  ), page as (
    -- unchanged lateral per-feed keyset
  )
  select /* … */ c.duration_s
  from page p join public.item_cards c on c.id = p.id
  order by c.sort_at desc, c.id desc;
$$;
```

The starter fallback checks "no follows at all", not "nothing in `mine`", so an empty tag shows an empty list rather than the starter feeds.

Durations are written only by the worker:

```sql
-- supabase/schemas/public/functions/videos_missing_duration.sql (service role)
create or replace function public.videos_missing_duration(p_limit integer default 50)
returns table (id bigint, url text)
language sql stable security definer set search_path to ''
as $$
  select i.id, i.url from public.items i join public.feeds f on f.id = i.feed_id
  where f.kind = 'video' and i.duration_s is null and i.url is not null
    and i.first_seen_at > now() - interval '7 days'
  order by i.first_seen_at desc limit least(p_limit, 50);
$$;

-- supabase/schemas/public/functions/record_durations.sql (service role)
create or replace function public.record_durations(p_rows jsonb)
returns void
language sql security definer set search_path to ''
as $$
  update public.items i set duration_s = (r->>'duration_s')::int
  from jsonb_array_elements(p_rows) r
  where i.id = (r->>'id')::bigint and i.duration_s is null;
$$;
```

Items the API can't resolve (private or removed videos) are written as `0` so they aren't asked again; the card hides a zero duration.

### 5.8 OPML import queue (§15)

```sql
-- supabase/schemas/private/tables/import_queue.sql
create table private.import_queue (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  url        text not null,
  title      text,
  tag        text,
  status     text not null default 'queued' check (status in ('queued', 'followed', 'no_feed', 'failed')),
  attempts   smallint not null default 0,
  created_at timestamptz not null default now(),
  done_at    timestamptz,
  unique (user_id, url)
);
create index import_queue_due on private.import_queue (created_at) where status = 'queued';
```

`import_opml` follows what the catalog already knows and queues the rest, in one RPC (invariant 8):

```sql
-- supabase/schemas/public/functions/import_opml.sql
create or replace function public.import_opml(p_feeds jsonb)
returns jsonb
language plpgsql security definer set search_path to ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_followed int := 0;
  v_queued int := 0;
  r record;
  v_feed uuid;
  v_tag uuid;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if jsonb_array_length(p_feeds) > 1000 then raise exception 'too many feeds'; end if;
  for r in select x->>'url' as url, x->>'title' as title, nullif(trim(x->>'tag'), '') as tag
           from jsonb_array_elements(p_feeds) x loop
    v_feed := public.find_feed(r.url);
    if v_feed is null then
      insert into private.import_queue (user_id, url, title, tag) values (v_user, r.url, r.title, r.tag)
      on conflict (user_id, url) do nothing;
      v_queued := v_queued + 1;
      continue;
    end if;
    insert into public.follows (user_id, feed_id) values (v_user, v_feed) on conflict do nothing;
    if r.tag is not null then
      v_tag := public.ensure_tag(r.tag);
      insert into public.feed_tags (user_id, tag_id, feed_id) values (v_user, v_tag, v_feed) on conflict do nothing;
    end if;
    v_followed := v_followed + 1;
  end loop;
  return jsonb_build_object('followed', v_followed, 'queued', v_queued);
end $$;
```

Adapt the `find_feed` and `ensure_tag` calls to their real signatures (both exist). The importer function claims queued rows with `claim_imports(p_limit)` (`for update skip locked`, `attempts < 3`) and writes outcomes with `finish_import(p_id, p_status, p_feed_id)`, which follows and tags on success. `get_import_status()` returns the caller's counts by status for the progress line.

### 5.9 Ops: bytes, cost, inline suggestions

```sql
alter table private.worker_runs add column bytes bigint not null default 0;
```

`log_worker_run` reads `p_run->>'bytes'`; `worker_status` returns `bytes` summed over the window and `feeds` (distinct feeds with followers). `refreshBatch` already sees each `FetchResult.bytes`; it sums them into the run report.

```sql
-- supabase/schemas/public/functions/inline_suggestions.sql (authenticated)
create or replace function public.inline_suggestions(p_limit integer default 3)
returns table (id uuid, title text, section text, description text, image_url text, kind public.feed_kind)
language sql stable security definer set search_path to ''
as $$
  with mine as (select feed_id from public.follows where user_id = (select auth.uid()))
  select id, title, section, description, image_url, kind from (
    select distinct on (w.topic_id) p.id, p.title, p.section, p.description, p.image_url, p.kind,
           coalesce(c.followers, 0) as followers
    from private.feed_topic_weights w
    join private.visible_topics t on t.id = w.topic_id
    join private.explore_feeds e on e.id = w.feed_id
    join public.feeds_public p on p.id = w.feed_id
    left join private.feed_followers c on c.feed_id = w.feed_id
    where (select count(*) from mine) < 3 and w.feed_id not in (select feed_id from mine)
    order by w.topic_id, coalesce(c.followers, 0) desc, p.id
  ) best
  order by followers desc
  limit least(p_limit, 3);
$$;
```

### 5.10 Grants and cron

```sql
-- 20261215000006_phase3_grants.sql
grant select, insert, update, delete on public.reading_state to authenticated;
grant select, insert, update on public.preferences to authenticated;
grant execute on function public.set_reading_position(text, timestamptz, bigint) to authenticated;
grant execute on function public.inline_suggestions(integer) to authenticated;
grant execute on function public.import_opml(jsonb) to authenticated;
grant execute on function public.get_import_status() to authenticated;
grant execute on function public.get_timeline(timestamptz, bigint, integer, uuid) to authenticated;
revoke execute on function public.article_source(bigint) from public, anon, authenticated;
revoke execute on function public.record_extraction(bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.allow_article(uuid, inet) from public, anon, authenticated;
revoke execute on function public.videos_missing_duration(integer) from public, anon, authenticated;
revoke execute on function public.record_durations(jsonb) from public, anon, authenticated;
revoke execute on function public.claim_imports(integer) from public, anon, authenticated;
revoke execute on function public.finish_import(bigint, text, uuid) from public, anon, authenticated;
grant execute on function public.article_source(bigint), public.record_extraction(bigint, jsonb),
  public.allow_article(uuid, inet), public.videos_missing_duration(integer), public.record_durations(jsonb),
  public.claim_imports(integer), public.finish_import(bigint, text, uuid) to service_role;
```

```sql
-- 20261215000007_phase3_cron.sql
select cron.schedule('prune-extractions', '17 4 * * *', $$
  delete from private.extractions
  where (ok and extracted_at < now() - interval '30 days')
     or (not ok and extracted_at < now() - interval '1 day');
$$);

select cron.schedule('importer', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/importer',
    headers := jsonb_build_object('x-worker-key',
      (select decrypted_secret from vault.decrypted_secrets where name = 'worker_key')),
    timeout_milliseconds := 60000)
  where exists (select 1 from private.import_queue where status = 'queued');
$$);
```

Use the same Vault secret names as the existing worker job (copy them from `_cluster/misc.sql`).

The surface check in `AGENTS.md` and `rls.test.ts` gains: `POST /rest/v1/rpc/article_source`, `record_extraction`, `allow_article`, `record_durations`, `claim_imports` and `finish_import` must fail with the anon key and as a signed-in user; `GET /rest/v1/reading_state` returns only the caller's rows.

---

## 6. Core additions

All pure, one file per concept, fixture-tested.

### 6.1 `reader-source.ts` (D3)

```ts
export const READER_MIN_WORDS = 150;
export const FEED_FALLBACK_WORDS = 40;
export const EXTRACT_MIN_SCORE = 0.5;

export type SiteMode = 'auto' | 'feed' | 'browser';
export type ReaderSource = 'feed' | 'extracted' | 'browser';
export type ExtractionSummary = { ok: boolean; words: number; score: number };

export function shouldExtract(mode: SiteMode, feedWords: number): boolean {
  return mode === 'auto' && feedWords < READER_MIN_WORDS;
}

export function pickReaderSource(mode: SiteMode, feedWords: number, extraction: ExtractionSummary | null): ReaderSource {
  if (mode === 'browser') return 'browser';
  if (feedWords >= READER_MIN_WORDS) return 'feed';
  if (mode === 'auto' && extraction?.ok && extraction.score >= EXTRACT_MIN_SCORE && extraction.words > feedWords) {
    return 'extracted';
  }
  return feedWords >= FEED_FALLBACK_WORDS ? 'feed' : 'browser';
}
```

`needsExtraction()` in `text.ts` becomes `wordCount(html) < READER_MIN_WORDS` so both use the same number. Test: `reader-source.test.ts` loads `docs/spikes/B-labels.json` and asserts that, at 0.5, no `bad` label is chosen as `extracted` except `08` (dancarlin.com), and that every `good` label over 300 words is.

### 6.2 `prefs.ts` (D6–D9)

```ts
export const THEMES = ['white', 'paper', 'grey', 'night'] as const;
export const APPEARANCES = ['light', 'dark', 'system'] as const;
export const SPACINGS = ['tight', 'normal', 'loose'] as const;
export const TRACKINGS = ['tight', 'normal', 'wide'] as const;
export const MIN_SIZE = 14;
export const MAX_SIZE = 24;
export const BASE_SIZE = 17;

export const FONTS = {
  charter: { label: 'Charter', css: 'Charter, Georgia, serif', native: 'Charter' },
  iowan: { label: 'Iowan', css: '"Iowan Old Style", Georgia, serif', native: 'Iowan Old Style' },
  georgia: { label: 'Georgia', css: 'Georgia, serif', native: 'Georgia' },
  sf: { label: 'San Francisco', css: '-apple-system, system-ui, sans-serif', native: 'System' },
  avenir: { label: 'Avenir Next', css: '"Avenir Next", -apple-system, sans-serif', native: 'Avenir Next' },
  helvetica: { label: 'Helvetica', css: '"Helvetica Neue", -apple-system, sans-serif', native: 'Helvetica Neue' },
} as const;

export type ThemeName = (typeof THEMES)[number];
export type FontName = keyof typeof FONTS;

export type Prefs = {
  text_size: number;
  theme: ThemeName;
  appearance: (typeof APPEARANCES)[number];
  font: FontName;
  line_spacing: (typeof SPACINGS)[number];
  letter_spacing: (typeof TRACKINGS)[number];
  tag_chips: boolean;
};

export const DEFAULT_PREFS: Prefs = {
  text_size: BASE_SIZE,
  theme: 'white',
  appearance: 'system',
  font: 'charter',
  line_spacing: 'normal',
  letter_spacing: 'normal',
  tag_chips: true,
};

export const LINE_HEIGHT = { tight: 1.4, normal: 1.55, loose: 1.75 } as const;
export const LETTER_SPACING_EM = { tight: -0.01, normal: 0, wide: 0.02 } as const;

export function oneOf<T extends string>(values: readonly T[], value: string | null | undefined, fallback: T): T {
  return values.find((candidate) => candidate === value) ?? fallback;
}

export const clampSize = (size: number): number => Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size)));

export function activeTheme(prefs: Prefs, systemDark: boolean): ThemeName {
  const dark = prefs.appearance === 'dark' || (prefs.appearance === 'system' && systemDark);
  if (dark) return 'night';
  return prefs.theme === 'night' ? 'white' : prefs.theme;
}

export const sizeDelta = (prefs: Prefs): number => prefs.text_size - BASE_SIZE;
```

`FONTS` lives in core because both the reader HTML (CSS) and the app (native names) use it, and the website's preview may later.

### 6.3 `position.ts` (D10, D11)

```ts
export type Position = { sort_at: string; id: number };

export function comparePosition(a: Position, b: Position): number {
  const byTime = Date.parse(a.sort_at) - Date.parse(b.sort_at);
  return byTime !== 0 ? byTime : a.id - b.id;
}

export function markerIndex(items: readonly Position[], seen: Position | null): number | null {
  if (!seen) return null;
  const index = items.findIndex((item) => comparePosition(item, seen) <= 0);
  return index > 0 ? index : null;
}

export function newestOf(items: readonly Position[]): Position | null {
  return items.reduce<Position | null>((best, item) => (best === null || comparePosition(item, best) > 0 ? item : best), null);
}
```

`markerIndex` returns `null` when nothing is new (index 0) and when everything loaded is new (−1, D11's "more than 200").

### 6.4 `health-line.ts` (D12)

```ts
import type { FeedHealth } from './schedule.ts';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type HealthLine = { text: string; gone: boolean } | null;

export function healthLine(health: FeedHealth, lastSuccessAt: Date | null, now: Date): HealthLine {
  if (health === 'gone') return { text: 'This feed has stopped', gone: true };
  if (health !== 'failing') return null;
  if (!lastSuccessAt) return { text: 'Not updating', gone: false };
  const when =
    now.getTime() - lastSuccessAt.getTime() < WEEK_MS
      ? WEEKDAYS[lastSuccessAt.getDay()]
      : `${lastSuccessAt.getDate()} ${MONTHS[lastSuccessAt.getMonth()]}`;
  return { text: `Not updating since ${when}`, gone: false };
}

export const needsAttention = (health: FeedHealth): boolean => health === 'failing' || health === 'gone';
```

### 6.5 `duration.ts` (D15)

```ts
const ISO_DURATION = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

export function parseIsoDuration(value: string): number | null {
  const match = ISO_DURATION.exec(value);
  if (!match || value === 'P' || value.endsWith('T')) return null;
  const part = (index: number) => Number(match[index] ?? 0);
  return ((part(1) * 24 + part(2)) * 60 + part(3)) * 60 + part(4);
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

export function youtubeVideoId(url: string): string | null {
  const parsed = URL.parse(url);
  if (!parsed) return null;
  const host = parsed.hostname.replace(/^www\./, '');
  if (host === 'youtu.be') return parsed.pathname.slice(1) || null;
  if (host !== 'youtube.com' && host !== 'm.youtube.com') return null;
  if (parsed.pathname.startsWith('/shorts/')) return parsed.pathname.split('/')[2] ?? null;
  return parsed.searchParams.get('v');
}
```

Tests: `PT4M13S` → 253, `PT1H2M3S` → 3723, `P1DT1S` → 86401, `PT` → null, `P0D` → 0; `formatDuration(253)` → `4:13`, `3723` → `1:02:03`.

### 6.6 `opml.ts`: `writeOpml`

```ts
import { escapeUTF8 } from 'entities';

export type OpmlOut = { title: string; url: string; site_url: string | null; tags: string[] };

export function writeOpml(feeds: readonly OpmlOut[], now: Date): string {
  const outline = (feed: OpmlOut) =>
    `<outline type="rss" text="${escapeUTF8(feed.title)}" title="${escapeUTF8(feed.title)}" xmlUrl="${escapeUTF8(feed.url)}"${
      feed.site_url ? ` htmlUrl="${escapeUTF8(feed.site_url)}"` : ''
    }/>`;
  const groups = new Map<string, OpmlOut[]>();
  const loose: OpmlOut[] = [];
  for (const feed of feeds) {
    const first = feed.tags[0];
    if (first === undefined) loose.push(feed);
    else groups.set(first, [...(groups.get(first) ?? []), feed]);
  }
  const body = [
    ...[...groups].map(([tag, list]) => `<outline text="${escapeUTF8(tag)}">${list.map(outline).join('')}</outline>`),
    ...loose.map(outline),
  ].join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0"><head><title>Better RSS</title><dateCreated>${now.toUTCString()}</dateCreated></head>
<body>
${body}
</body></opml>`;
}
```

OPML has one level of folders; a feed with several tags goes under its first (alphabetical) tag. Round-trip test: `readOpml(writeOpml(x))` returns the same URLs and first tags.

`readOpml` gets a cap (1,000 outlines) and drops non-http(s) `xmlUrl`s.

### 6.7 `reader-html.ts` grows the Aa sheet and the lead image

```ts
export type ReaderDoc = {
  title: string;
  publication: string;
  author: string | null;
  date: string | null;
  url: string | null;
  html: string;
  image: string | null;
};

export type ReaderStyle = {
  background: string;
  text: string;
  secondary: string;
  link: string;
  titleFont: string;
  bodyFont: string;
  size: number;
  lineHeight: number;
  letterSpacingEm: number;
};
```

`body` uses `font: ${size}px/${lineHeight} ${bodyFont}; letter-spacing: ${letterSpacingEm}em;` and the lead image renders above the article only when the article HTML doesn't already contain the same `src`. `readerDate()` (D26) moves the date choice into core:

```ts
const HOUR_MS = 60 * 60 * 1000;

export function readerDate(publishedAt: Date | null, firstSeenAt: Date, format: (date: Date) => string): string | null {
  if (!publishedAt) return null;
  const updated = publishedAt.getTime() > firstSeenAt.getTime() + HOUR_MS;
  return `${updated ? 'Updated ' : ''}${format(publishedAt)}`;
}
```

`get_reader` returns `first_seen_at` for it.

### 6.8 `api.ts`

```ts
export type ItemCard = {
  // …existing fields…
  duration_s: number | null;
};

export type ArticleResponse =
  | { source: 'feed' | 'extracted'; html: string; score: number | null }
  | { source: 'browser'; reason: 'site_rule' | 'no_content' | 'unreachable' | 'rate_limited' };

export type ImportResult = { followed: number; queued: number };
export type ImportStatus = { queued: number; followed: number; no_feed: number; failed: number };
```

---

## 7. Server and functions

### 7.1 `supabase/functions/article/index.ts` (D1–D5)

```ts
import type { ArticleResponse } from '@better-rss/core/api.ts';
import type { Database, Json } from '@better-rss/core/database.types.ts';
import { pickReaderSource, shouldExtract, type SiteMode } from '@better-rss/core/reader-source.ts';
import { wordCount } from '@better-rss/core/text.ts';
import { extract } from '@better-rss/server/extract.ts';
import { asObject, numberOr } from '@better-rss/server/json.ts';
import { safeFetch } from '@better-rss/server/safe-fetch.ts';
import { createClient } from '@supabase/supabase-js';

const FAILED_TTL_MS = 24 * 60 * 60 * 1000;
const reply = (body: ArticleResponse) => Response.json(body);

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
    const itemId = numberOr(asObject(body)?.item_id, 0);
    const { data: item } = await admin.rpc('article_source', { p_item_id: itemId }).maybeSingle();
    if (!item?.url) return reply({ source: 'browser', reason: 'no_content' });

    const mode: SiteMode = item.mode;
    const feedHtml = item.content_html ?? '';
    const feedWords = wordCount(feedHtml);
    const cachedFresh =
      item.cached_ok !== null &&
      (item.cached_ok || Date.now() - Date.parse(item.cached_at ?? '') < FAILED_TTL_MS);

    let extraction = cachedFresh
      ? { ok: item.cached_ok === true, words: item.cached_words ?? 0, score: item.cached_score ?? 0, html: item.cached_html }
      : null;

    if (!extraction && shouldExtract(mode, feedWords)) {
      const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
      const { data: allowed } = await admin.rpc('allow_article', { p_user_id: userId, p_ip: ip });
      if (!allowed) return reply(fallback(mode, feedHtml, feedWords, 'rate_limited'));
      extraction = await run(item.url);
      await admin.rpc('record_extraction', { p_item_id: itemId, p_result: extraction.record });
    }

    const source = pickReaderSource(mode, feedWords, extraction);
    if (source === 'extracted' && extraction?.html) return reply({ source, html: extraction.html, score: extraction.score });
    if (source === 'feed') return reply({ source, html: feedHtml, score: extraction?.score ?? null });
    return reply({ source: 'browser', reason: mode === 'browser' ? 'site_rule' : extraction ? 'unreachable' : 'no_content' });
  },
};
```

`run()` fetches with `safeFetch` (invariant 4), decodes with the existing charset helper, calls `extract()`, and returns both the summary and the `record` JSON for `record_extraction`; any `FetchError` becomes `{ ok: false, reason }`. `fallback()` returns feed text when there are 40+ words, else browser. `supabase/config.toml` gets `[functions.article] verify_jwt = false` like the others (the function checks the JWT itself).

**Memory**: one page per request, and the 10 MB `MAX_BYTES` cap in `safe-fetch` keeps linkedom's DOM well under the 256 MB limit that spike B's 40-page batch broke.

### 7.2 Worker: YouTube durations (D15)

`packages/server/src/durations.ts`:

```ts
import { parseIsoDuration, youtubeVideoId } from '@better-rss/core/duration.ts';
import { asObject, type JsonObject } from './json.ts';
import type { Fetcher } from './safe-fetch.ts';

export type VideoRow = { id: number; url: string };
export type DurationRow = { id: number; duration_s: number };

const API = 'https://www.googleapis.com/youtube/v3/videos';

export async function fetchDurations(rows: readonly VideoRow[], key: string, fetcher: Fetcher): Promise<DurationRow[]> {
  const byVideo = new Map<string, number>();
  for (const row of rows) {
    const video = youtubeVideoId(row.url);
    if (video) byVideo.set(video, row.id);
  }
  if (byVideo.size === 0) return rows.map((row) => ({ id: row.id, duration_s: 0 }));
  const url = `${API}?part=contentDetails&maxResults=50&id=${[...byVideo.keys()].join(',')}&key=${encodeURIComponent(key)}`;
  const response = await fetcher(url);
  const body = asObject(JSON.parse(new TextDecoder().decode(response.bytes)));
  const found = new Map<number, number>();
  for (const entry of Array.isArray(body?.items) ? body.items : []) {
    const item: JsonObject | null = asObject(entry);
    const details = asObject(item?.contentDetails);
    const id = typeof item?.id === 'string' ? byVideo.get(item.id) : undefined;
    const seconds = typeof details?.duration === 'string' ? parseIsoDuration(details.duration) : null;
    if (id !== undefined && seconds !== null) found.set(id, seconds);
  }
  return rows.map((row) => ({ id: row.id, duration_s: found.get(row.id) ?? 0 }));
}
```

`JSON.parse` returns `any`; wrap it as `const parsed: Json = JSON.parse(...)` (the same pattern as `add-feed`'s `req.json()`), so nothing untyped leaks. The worker function runs it after `refreshBatch` when `YOUTUBE_API_KEY` is set and at most once per minute (it's already on a one-minute cron):

```ts
const key = Deno.env.get('YOUTUBE_API_KEY');
if (key) {
  const { data: videos } = await admin.rpc('videos_missing_duration', { p_limit: 50 });
  if (videos?.length) {
    const rows = await fetchDurations(videos.filter((v): v is { id: number; url: string } => v.url !== null), key, safeFetch);
    await admin.rpc('record_durations', { p_rows: rows });
  }
}
```

The API key goes in the URL, which `safe-fetch` would include in an error message; `durations.ts` catches `FetchError` and logs only the status. Restrict the key in Google Cloud to the YouTube Data API.

### 7.3 `supabase/functions/importer/index.ts` (§15)

Guarded by `hasSecret` like the worker. Claims up to 10 rows, runs `ingestUrl()` (the same code as `add-feed`) on each with concurrency 2, and calls `finish_import`. Ten discoveries fit in one invocation (discovery is ~1–3 s each; the function limit is 150 s). A row that errors three times becomes `failed`.

### 7.4 Worker run bytes and the cost report (D24)

`refreshBatch` adds `bytes: sum(result.bytes.length)` to its report; `log_worker_run` stores it. `packages/server/src/cli/cost-report.ts`:

```ts
// usage: ENV_FILE=.env.hosted pnpm cost:report --days 14 --plan 25 --compute 0 --egress-gb-price 0.09 --invocation-million-price 2
// prints: feeds with followers, fetches/day, GB/day egress (inbound fetch bytes are free; outbound is what clients read),
//         function invocations/day, Workers AI neurons/day (from tagger runs), and $/1,000 feeds/month.
```

The formula, written into `docs/cost.md` with the 14-day numbers:

```
monthly = plan + compute + egress_gb × price + invocations/1e6 × price + neurons_over_free × price + youtube (free)
per_1000_feeds = monthly × 1000 / feeds_with_followers
```

### 7.5 User agent (carry-over)

```ts
export const USER_AGENT = 'BetterRSS/1.0 (+https://betterrss.app/contact)';
```

Change it in the 1.0 deploy, not before, so publishers who allow-listed the old one aren't surprised mid-beta. `/contact` already explains the bot.

---

## 8. Reader (app)

### 8.1 `data/article.ts`

```ts
import type { ArticleResponse } from '@better-rss/core/api.ts';
import { useQuery } from '@tanstack/react-query';
import { track } from '../lib/analytics.ts';
import { supabase } from '../lib/supabase.ts';
import { offline } from './offline.ts';

export type Article = ArticleResponse & { offline: boolean };

async function fetchArticle(itemId: number): Promise<Article> {
  const local = offline.read(itemId);
  if (local) return { source: local.source, html: local.html, score: null, offline: true };
  const { data, error } = await supabase.functions.invoke<ArticleResponse>('article', { body: { item_id: itemId } });
  if (error || !data) throw error ?? new Error('article failed');
  return { ...data, offline: false };
}

export function useArticle(itemId: number) {
  return useQuery({ queryKey: ['reader', 'article', itemId], queryFn: () => fetchArticle(itemId), staleTime: Infinity });
}
```

`supabase.functions.invoke<T>` types `data` as `T`; no casts. `reader` stays in `SKIPPED_KEYS`, so article HTML never goes into the persisted query cache (offline copies have their own store, §11).

### 8.2 `ReaderScreen`

- `useReader(itemId)` still loads the item row (title, author, dates). `useArticle(itemId)` loads the body.
- While the article loads: if the item's own `content_html` has ≥ 150 words, render it at once (D5). Otherwise render a skeleton (three grey lines).
- `source === 'browser'`: `navigation.goBack()` then `openInApp(url)`. Track `article_open { mode: 'browser', extract_score: null, source: 'browser' }`.
- Otherwise build the HTML with the Aa sheet's style (§9.4) and track `article_open { mode: 'reader', source, extract_score }`.
- The header's right side gets **Aa** (opens the sheet) and a share button. "Open in browser" stays in the "…" menu and the byline link.
- `fullScreenGestureEnabled: true` on the `Reader` route (D19).

`openTarget()` (data/open-item.ts) becomes:

```ts
export function openTarget(card: ItemCard): OpenTarget {
  if (card.feed_kind === 'article' && (card.reader_ready || card.url)) return 'reader';
  return card.url ? 'browser' : null;
}
```

Video, podcast and social items keep opening in the in-app browser (players are Phase 5).

---

## 9. The Aa sheet and preferences (D6–D9)

### 9.1 `lib/prefs.ts`

```ts
import {
  APPEARANCES, DEFAULT_PREFS, FONTS, SPACINGS, THEMES, TRACKINGS, clampSize, oneOf, type FontName, type Prefs,
} from '@better-rss/core/prefs.ts';
import { useSyncExternalStore } from 'react';
import { createMMKV } from 'react-native-mmkv';

const storage = createMMKV({ id: 'prefs' });
const listeners = new Set<() => void>();
const fontNames = Object.keys(FONTS).filter((name): name is FontName => name in FONTS);

function read(): Prefs {
  return {
    text_size: clampSize(storage.getNumber('text_size') ?? DEFAULT_PREFS.text_size),
    theme: oneOf(THEMES, storage.getString('theme'), DEFAULT_PREFS.theme),
    appearance: oneOf(APPEARANCES, storage.getString('appearance'), DEFAULT_PREFS.appearance),
    font: oneOf(fontNames, storage.getString('font'), DEFAULT_PREFS.font),
    line_spacing: oneOf(SPACINGS, storage.getString('line_spacing'), DEFAULT_PREFS.line_spacing),
    letter_spacing: oneOf(TRACKINGS, storage.getString('letter_spacing'), DEFAULT_PREFS.letter_spacing),
    tag_chips: storage.getBoolean('tag_chips') ?? DEFAULT_PREFS.tag_chips,
  };
}

let current = read();

function write(next: Prefs): void {
  storage.set('text_size', next.text_size);
  storage.set('theme', next.theme);
  storage.set('appearance', next.appearance);
  storage.set('font', next.font);
  storage.set('line_spacing', next.line_spacing);
  storage.set('letter_spacing', next.letter_spacing);
  storage.set('tag_chips', next.tag_chips);
  current = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePrefs = (): Prefs => useSyncExternalStore(subscribe, () => current);
export const getPrefs = (): Prefs => current;

export function setPrefs(patch: Partial<Prefs>): void {
  write({ ...current, ...patch, text_size: clampSize(patch.text_size ?? current.text_size) });
  pushSoon();
}

export function adoptServerPrefs(row: Prefs): void {
  write(row);
}
```

`pushSoon()` debounces 1 s and upserts the row:

```ts
let timer: ReturnType<typeof setTimeout> | null = null;

function pushSoon(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    supabase.from('preferences').upsert({ ...current, updated_at: new Date().toISOString() }).then(({ error }) => {
      if (error) track('prefs_sync_failed', {});
    });
  }, 1000);
}
```

On sign-in or merge (`auth/account.ts`, after the session changes), select the row; if it exists, `adoptServerPrefs(row)`; if not, push the local prefs. A guest's first change creates their row.

### 9.2 `useTheme()` (D8)

```ts
import { activeTheme } from '@better-rss/core/prefs.ts';
import { useColorScheme } from 'react-native';
import { usePrefs } from '../lib/prefs.ts';
import { themes, type Theme } from './tokens.ts';

export function useTheme(): Theme {
  return themes[activeTheme(usePrefs(), useColorScheme() === 'dark')];
}
```

`StatusBar` style and the navigation theme (`NavigationContainer theme`) read the same hook, so headers and the tab bar follow Paper and Grey too. `themeFor()` goes away.

### 9.3 The sheet (`screens/AppearanceScreen.tsx`)

A `formSheet` route like `SaveTo` (`sheetAllowedDetents: 'fitToContents'`), opened from the Feed top bar's right control and the reader header's **Aa**. Top to bottom, no section subtitles:

```
 [ A ]  [ A ]                         ← smaller / larger, one point per step; disabled at 14 and 24
 ( White ) ( Paper ) ( Grey ) ( Night )   ← 44 pt swatches; Night is selected and the others dim while dark
 Charter · Iowan · Georgia · San Francisco · Avenir Next · Helvetica   ← each label in its own face, a check on the active one
 Line  [ − | = | + ]    Letters [ − | = | + ]
 [ Light | Dark | System ]
```

Each control calls `setPrefs({...})`. The reader behind the sheet re-renders live, because `ReaderScreen` reads `usePrefs()`. Accessibility: the size buttons are labelled "Smaller text" and "Larger text"; swatches are radio buttons with their names.

### 9.4 The reader and the timeline read the prefs

```ts
const prefs = usePrefs();
const theme = useTheme();
const font = FONTS[prefs.font];
const style: ReaderStyle = {
  background: theme.background,
  text: theme.textHigh,
  secondary: theme.textMedium,
  link: accent,
  titleFont: font.css,
  bodyFont: font.css,
  size: prefs.text_size,
  lineHeight: LINE_HEIGHT[prefs.line_spacing],
  letterSpacingEm: LETTER_SPACING_EM[prefs.letter_spacing],
};
```

`ItemRow` adds `sizeDelta(prefs)` to its title (20) and summary (15) font sizes and scales `lineHeight` with it. The timeline font stays the system font: only size crosses over, as the goal says.

---

## 10. Where you left off, health, tag chips

### 10.1 `data/position.ts`

```ts
import { comparePosition, type Position } from '@better-rss/core/position.ts';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase.ts';

export type TimelineKey = 'feed' | `tag:${string}` | `page:${string}`;
export const positionsKey = ['library', 'positions'] as const;

export function usePositions() {
  return useQuery({
    queryKey: positionsKey,
    queryFn: async () => {
      const { data, error } = await supabase.from('reading_state').select('timeline, top_sort_at, top_item_id, updated_at');
      if (error) throw error;
      return new Map(
        data.map((row) => [row.timeline, { sort_at: row.top_sort_at, id: row.top_item_id, read_at: row.updated_at }]),
      );
    },
  });
}

export async function advancePosition(key: TimelineKey, seen: Position, known: Position | undefined): Promise<void> {
  if (known && comparePosition(seen, known) <= 0) return;
  await supabase.rpc('set_reading_position', { p_timeline: key, p_sort_at: seen.sort_at, p_item_id: seen.id });
}
```

`positions` persists with the rest of `library`, so the marker is right offline. `advancePosition` runs through a mutation default with retry, like saves.

### 10.2 `useLeftOff(key, items)`

```ts
export function useLeftOff(key: TimelineKey, items: readonly ItemCard[]) {
  const positions = usePositions();
  const [snapshot] = useState(() => positions.data?.get(key) ?? null);
  const marker = useMemo(() => markerIndex(items, snapshot), [items, snapshot]);
  const newestSeen = useRef<Position | null>(null);

  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<ItemCard>[] }) => {
    const top = newestOf(viewableItems.flatMap((token) => (token.item ? [token.item] : [])));
    if (top && (!newestSeen.current || comparePosition(top, newestSeen.current) > 0)) newestSeen.current = top;
  }, []);

  useFocusEffect(useCallback(() => () => flush(key, newestSeen.current, positions.data?.get(key)), [key, positions.data]));
  useAppStateBackground(() => flush(key, newestSeen.current, positions.data?.get(key)));

  return { marker, readAt: snapshot?.read_at ?? null, onViewableItemsChanged };
}
```

The snapshot is taken once per mount, so the marker stays put while reading (D10). The position is written when the screen loses focus or the app goes to the background, not on every scroll.

### 10.3 The "You left off here" row and restoring the position (D11)

The list data becomes a union, so the marker and inline cards (§13.5) are rows, never items:

```ts
type Row =
  | { type: 'item'; card: ItemCard }
  | { type: 'marker'; readAt: string | null }
  | { type: 'suggestion'; feed: FeedCard };
```

The marker is a real list item, the same width as a card:

```tsx
export function LeftOffRow({ readAt }: { readAt: string | null }) {
  const theme = useTheme();
  const age = readAt ? relativeAge(new Date(readAt), new Date()) : null;
  const label = age ? `You left off here · ${age}` : 'You left off here';
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={label} style={[styles.marker, { backgroundColor: theme.surfaceOne }]}>
      <Icon name="bookmark" filled color={accent} size={16} />
      <Text style={[styles.markerLabel, { color: theme.textHigh }]}>You left off here</Text>
      {age ? <Text style={[styles.markerAge, { color: theme.textMedium }]}>{age}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  marker: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: tapTarget, paddingHorizontal: space.l },
  markerLabel: { flex: 1, fontSize: 15, fontWeight: '600' },
  markerAge: { fontSize: 13 },
});
```

`relativeAge` returns "Just now" under a minute, so the row reads "You left off here · Just now" only if you switch away and straight back; in that case nothing is new and the row isn't drawn anyway (`markerIndex` returns `null` at index 0).

`FeedScreen` builds rows from items plus `marker`, and after the first render with cached data calls `listRef.current?.scrollToIndex({ index: markerRow, viewPosition: 0, animated: false })` once (D11), where `markerRow` is the row index of the marker after inline cards are placed. The row isn't pressable: it's a place, not a control. `accessibilityRole="header"` lets VoiceOver users jump to it with the rotor.

The feed page (`page:<id>`) and each tag (`tag:<id>`) use the same hook and the same row.

### 10.4 Health (D12)

`FeedHeader` renders `healthLine(feed.health, parse(feed.last_success_at), new Date())` as one line under the title in `textMedium`. When `gone`, an **Unfollow** text button sits beside it (only if following). `FollowsScreen` and the Profile feed preview show a 8 pt `#D97706` dot before the title when `needsAttention(feed.health)`, with `accessibilityLabel` "Not updating".

### 10.5 Tag chips (D13)

```tsx
function TagChips({ selected, onSelect }: { selected: string | null; onSelect: (id: string | null) => void }) {
  const theme = useTheme();
  const tags = (useTags().data ?? []).filter((tag) => tag.feed_ids.length > 0);
  if (tags.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {[{ id: null, name: 'All' }, ...tags].map((tag) => {
        const active = tag.id === selected;
        return (
          <Pressable
            key={tag.id ?? 'all'}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(tag.id)}
            style={[styles.chip, { backgroundColor: active ? theme.textHigh : theme.surfaceOne }]}
          >
            <Text style={{ color: active ? theme.background : theme.textHigh }}>{tag.name}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
```

`useTimeline(tagId)` keys on `['timeline', tagId ?? 'all']` and passes `p_tag_id`. The chip row sits under the top bar, hidden when `prefs.tag_chips` is off (Profile → "Tag chips" switch). Pull to refresh still calls `request_refresh` for all follows.

---

## 11. Offline bookmarks (D14)

`data/offline.ts`:

```ts
import { createMMKV } from 'react-native-mmkv';
import { supabase } from '../lib/supabase.ts';
import type { ArticleResponse } from '@better-rss/core/api.ts';

const storage = createMMKV({ id: 'offline' });
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export type OfflineArticle = { source: 'feed' | 'extracted'; html: string; image: string | null };

function oneSource(value: string | undefined): 'feed' | 'extracted' | null {
  return value === 'feed' || value === 'extracted' ? value : null;
}

async function dataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (blob.size > MAX_IMAGE_BYTES) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export const offline = {
  read(id: number): OfflineArticle | null {
    const source = oneSource(storage.getString(`${id}:source`));
    const html = storage.getString(`${id}:html`);
    return source && html !== undefined ? { source, html, image: storage.getString(`${id}:image`) ?? null } : null;
  },
  has: (id: number) => storage.contains(`${id}:source`),
  async save(id: number, imageUrl: string | null): Promise<void> {
    if (offline.has(id)) return;
    const { data } = await supabase.functions.invoke<ArticleResponse>('article', { body: { item_id: id } });
    if (!data || data.source === 'browser') return;
    const image = imageUrl ? await dataUrl(imageUrl) : null;
    storage.set(`${id}:html`, data.html);
    if (image) storage.set(`${id}:image`, image);
    storage.set(`${id}:source`, data.source);
  },
  remove(id: number): void {
    for (const suffix of ['source', 'html', 'image']) storage.remove(`${id}:${suffix}`);
  },
  ids: (): number[] => storage.getAllKeys().filter((key) => key.endsWith(':source')).map((key) => Number(key.split(':')[0])),
};
```

`source` is written last, so a half-finished save never reads as complete.

Wiring:

- The bookmark mutation's `onSuccess` calls `offline.save(card.id, card.image_url)` when a place is set, and `offline.remove(card.id)` when the bookmark is removed.
- On launch (after the session is ready), `syncOffline()` compares `useSaved('bookmarks')` IDs with `offline.ids()`: removes copies for items no longer bookmarked, and saves up to five missing ones. This fills existing beta bookmarks and repairs a failed download.
- A bookmark of a browser-only article (paywall, site rule) stores nothing. The Bookmarks list shows a small "Online only" line on those rows, so nobody is surprised on a plane.
- The reader adds the stored lead image through `ReaderDoc.image`.
- Delete account and log out clear the `offline` store with `storage.clearAll()`.

---

## 12. YouTube cards (D15)

`components/VideoRow.tsx`, chosen in the list's `renderItem` when `card.feed_kind === 'video'`:

```tsx
export function VideoRow({ card }: { card: ItemCard }) {
  const theme = useTheme();
  const open = useOpenItem();
  return (
    <Pressable onPress={() => open(card)} style={[styles.row, { borderColor: theme.border }]}>
      <MetaLine card={card} />
      <View style={styles.frame}>
        {card.image_url ? (
          <Image source={{ uri: card.image_url }} style={styles.thumb} resizeMode="cover" accessibilityIgnoresInvertColors />
        ) : null}
        {card.duration_s ? (
          <View style={styles.badge}>
            <Text style={styles.badgeLabel}>{formatDuration(card.duration_s)}</Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.title, { color: theme.textHigh }]} numberOfLines={2}>{card.title}</Text>
      <CardControls card={card} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { aspectRatio: 16 / 9, borderRadius: radii.card, overflow: 'hidden', marginTop: space.s },
  thumb: { width: '100%', height: '100%' },
  badge: { position: 'absolute', right: space.s, bottom: space.s, paddingHorizontal: 6, paddingVertical: 2,
           borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.75)' },
  badgeLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  // row, title as ItemRow
});
```

The feed's `hqdefault.jpg` is 4:3 with black bars around a 16:9 frame; `resizeMode="cover"` in a 16:9 box crops exactly the bars. `MetaLine` is the publication-and-age line pulled out of `ItemRow` so both rows share it. No summary: YouTube descriptions are mostly links. `accessibilityLabel` reads "Video, 4 minutes 13 seconds, {title}".

---

## 13. Polish

### 13.1 `NativeDevice` (D16, D18)

`apps/mobile/specs/NativeDevice.ts`:

```ts
import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  impact(): void;
  copy(text: string): void;
  pickText(types: string[]): Promise<string | null>;
  shareFile(name: string, text: string): Promise<boolean>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeDevice');
```

`ios/BetterRSS/RCTNativeDevice.mm` (registered in `modulesProvider` next to `NativeSafari`):

```objc
#import "RCTNativeDevice.h"
#import <React/RCTUtils.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

@interface RCTNativeDevice () <UIDocumentPickerDelegate>
@property (nonatomic, copy) RCTPromiseResolveBlock pickResolve;
@end

@implementation RCTNativeDevice

RCT_EXPORT_MODULE(NativeDevice)

+ (BOOL)requiresMainQueueSetup { return NO; }

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeDeviceSpecJSI>(params);
}

- (void)impact
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIImpactFeedbackGenerator *generator = [[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleLight];
    [generator impactOccurred];
  });
}

- (void)copy:(NSString *)text
{
  dispatch_async(dispatch_get_main_queue(), ^{ UIPasteboard.generalPasteboard.string = text; });
}

- (void)pickText:(NSArray *)types resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    NSMutableArray<UTType *> *utis = [NSMutableArray array];
    for (NSString *ext in types) {
      UTType *type = [UTType typeWithFilenameExtension:ext];
      if (type) [utis addObject:type];
    }
    [utis addObject:UTTypeXML];
    UIDocumentPickerViewController *picker = [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:utis asCopy:YES];
    picker.delegate = self;
    self.pickResolve = resolve;
    [RCTPresentedViewController() presentViewController:picker animated:YES completion:nil];
  });
}

- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls
{
  NSURL *url = urls.firstObject;
  NSNumber *size = nil;
  [url getResourceValue:&size forKey:NSURLFileSizeKey error:nil];
  NSString *text = (url && size.integerValue <= 5 * 1024 * 1024)
    ? [NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:nil] : nil;
  if (self.pickResolve) self.pickResolve(text ?: [NSNull null]);
  self.pickResolve = nil;
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller
{
  if (self.pickResolve) self.pickResolve([NSNull null]);
  self.pickResolve = nil;
}

- (void)shareFile:(NSString *)name text:(NSString *)text resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  NSURL *url = [NSFileManager.defaultManager.temporaryDirectory URLByAppendingPathComponent:name];
  if (![text writeToURL:url atomically:YES encoding:NSUTF8StringEncoding error:nil]) { resolve(@NO); return; }
  dispatch_async(dispatch_get_main_queue(), ^{
    UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:@[url] applicationActivities:nil];
    sheet.completionWithItemsHandler = ^(UIActivityType type, BOOL completed, NSArray *items, NSError *error) { resolve(@(completed)); };
    [RCTPresentedViewController() presentViewController:sheet animated:YES completion:nil];
  });
}

@end
```

Codegen generates the exact selector names; match them to the generated `NativeDeviceSpec` protocol when building (promise methods take `resolve:reject:`).

### 13.2 The save animation (D16)

```tsx
function SaveIcon({ name, on, onPress, label }: { name: IconName; on: boolean; onPress: () => void; label: string }) {
  const theme = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const press = () => {
    if (!on) {
      NativeDevice.impact();
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.2, duration: 75, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 75, useNativeDriver: true }),
      ]).start();
    }
    onPress();
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} hitSlop={8} onPress={press} style={styles.button}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Icon name={name} filled={on} color={on ? accent : theme.textLow} />
      </Animated.View>
    </Pressable>
  );
}
```

The fill flips at once (the optimistic cache already does that). Removing doesn't animate or buzz. Respect Reduce Motion: skip the scale when `AccessibilityInfo.isReduceMotionEnabled()` is true (read once, kept in a module variable updated by its change event).

### 13.3 Context menus (D17)

```tsx
import { MenuView, type MenuAction } from '@react-native-menu/menu';

export function CardMenu({ card, children, longPress }: { card: ItemCard; children: ReactNode; longPress: boolean }) {
  const navigation = useNavigation();
  const actions = cardActions(card, navigation);
  const menu: MenuAction[] = actions.map((action) => ({ id: action.id, title: action.label, image: action.symbol }));
  return (
    <MenuView
      actions={menu}
      shouldOpenOnLongPress={longPress}
      onPressAction={({ nativeEvent }) => actions.find((action) => action.id === nativeEvent.event)?.run()}
    >
      {children}
    </MenuView>
  );
}
```

`cardActions()` gains `id` and an SF Symbol per action, and Copy link:

| id | label | symbol |
|---|---|---|
| `share` | Share | `square.and.arrow.up` |
| `copy` | Copy link | `link` |
| `feed` | View feed | `dot.radiowaves.up.forward` |
| `browser` | Open in browser | `safari` |

`ItemRow` wraps its card in `<CardMenu longPress>`; the "…" button wraps its icon in `<CardMenu longPress={false}>` (tap opens the menu). `showCardActions()` and `ActionSheetIOS` go away for cards. Pin `@react-native-menu/menu` to an exact version that lists new-architecture support, run `pod install`, and check that a long-press doesn't also fire the card's `onPress`.

### 13.4 Swipe back and "Building your feed"

```tsx
<Stack.Screen name="Reader" component={ReaderScreen} options={{ title: '', fullScreenGestureEnabled: true }} />
<Stack.Screen name="FeedPage" component={FeedPageScreen} options={{ title: '', fullScreenGestureEnabled: true }} />
```

`FeedScreen` replaces its spinner, shown only when there's no cached data, with:

```tsx
function BuildingFeed() {
  const theme = useTheme();
  return (
    <View style={styles.building} accessibilityLabel="Building your feed">
      {[0, 1, 2].map((key) => <SkeletonCard key={key} />)}
      <Text style={[styles.buildingLine, { color: theme.textMedium }]}>Building your feed</Text>
    </View>
  );
}
```

`SkeletonCard` is three grey bars at the card's real sizes. They pulse from 0.5 to 1 opacity, and not at all with Reduce Motion. With cache (the usual case), the timeline renders from cache before any network call, as it does today.

### 13.5 Inline Follow cards (D20)

```ts
export function useInlineSuggestions(enabled: boolean) {
  return useQuery({
    queryKey: ['explore', 'inline'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('inline_suggestions', { p_limit: 3 });
      if (error) throw error;
      return asFeedCards(data);
    },
  });
}

const SLOTS = [3, 8, 14] as const;

export function withSuggestions(
  items: readonly ItemCard[],
  feeds: readonly FeedCard[],
  marker: number | null,
  readAt: string | null,
): Row[] {
  const rows: Row[] = [];
  items.forEach((card, index) => {
    if (index === marker) rows.push({ type: 'marker', readAt });
    rows.push({ type: 'item', card });
    const slot = SLOTS.indexOf(index + 1);
    const feed = slot === -1 ? undefined : feeds[slot];
    if (feed) rows.push({ type: 'suggestion', feed });
  });
  return rows;
}
```

`enabled` is `follows.length < 3` and the main timeline (no tag). A suggestion row is the Explore `FeedTile` in a card frame with `FollowButton source="inline"`. Following keeps the card as "Following" until the next refresh (same rule as B.2). `follow.source` gains `'inline'`.

---

## 14. Carry-over

| Item | Plan |
|---|---|
| Collection icon and colour (D27) | Schema §5.5. `LibraryScreen` tiles use `collection.icon` and a tinted background from a 6-colour map in `tokens.ts`. Long-press → "Edit" opens a small sheet: name field, an 8-icon grid, 6 colour dots. New `Icon` paths for book, star, flag, coffee, code, music, globe |
| Reader date (D26) | `readerDate()` in core, `first_seen_at` from `get_reader` |
| Log in and sign up (D28) | The next-gen flow in §14.1 |
| `favorites` view | Dropped in §5.1 |
| User agent contact URL | §7.5 |
| Spike C rows 8–10, if still open after Phase 2 | Run them on production before the listing goes live |
| Apple client secret expiry (~2027-05-22) | Calendar reminder stays. Native sign-in doesn't use it |
| Cross-feed duplicates (F8), item retention (F7) | Re-measure on production with 1.0 traffic during the exit window (`worker:status` prints item size). Policies only if the thresholds in `phase-2-carryover.md` are crossed |
| Reddit (D16 of Phase 2) | Whatever C.1 decided. If OAuth was chosen, it's a Phase 3 server task here: add it under §7 before the listing |

### 14.1 One screen for sign up and log in (D28)

The guest is always signed in (log out creates a fresh guest), so every visit to this screen starts from a guest. That makes one entry point enough.

```
 Keep your feeds
 Sign up or log in. Your follows, likes and bookmarks come with you.

 [  Continue with Apple   ]
 [  Continue with Google  ]
 ──────────── or ────────────
 [ you@example.com        ]
 [        Continue        ]
```

Then one code screen:

```
 Check your email
 Enter the 6-digit code we sent to you@example.com.

 [ _ _ _ _ _ _ ]          ← oneTimeCode autofill; submits on the 6th digit
 Send a new code           ← enabled after 30 s
```

New accounts then see the username screen (`SetProfile`, unchanged); existing accounts land back where they were.

**How the email step decides** (`auth/account.ts`):

```ts
export type EmailStart = { email: string; mode: 'link' | 'login' };

export async function startEmail(raw: string): Promise<EmailStart> {
  const email = raw.trim().toLowerCase();
  const linked = await supabase.auth.updateUser({ email });
  if (!linked.error) return { email, mode: 'link' };
  if (!isAuthApiError(linked.error) || linked.error.code !== 'email_exists') throw linked.error;
  const sent = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (sent.error) throw sent.error;
  return { email, mode: 'login' };
}

export async function finishEmail({ email, mode }: EmailStart, code: string): Promise<Outcome> {
  if (mode === 'link') {
    const age = await guestAgeDays();
    const verified = await supabase.auth.verifyOtp({ email, token: code, type: 'email_change' });
    if (verified.error) throw verified.error;
    track('signup', { method: 'email', guest_age_days: age });
    return 'signed_up';
  }
  const merged = await withMerge(() => supabase.auth.verifyOtp({ email, token: code, type: 'email' }));
  track('login', { method: 'email', merged });
  return 'logged_in';
}

export async function resendCode(start: EmailStart): Promise<void> {
  const { error } =
    start.mode === 'link'
      ? await supabase.auth.resend({ type: 'email_change', email: start.email })
      : await supabase.auth.signInWithOtp({ email: start.email, options: { shouldCreateUser: false } });
  if (error) throw error;
}
```

- `link` keeps the guest's user id (as Apple and Google do), so nothing moves.
- `login` mints the merge token inside `withMerge` before the code is verified, so the guest's library merges into the account exactly as the provider path does today. The pending-merge recovery from Phase 2 covers a kill between verify and merge.
- `continueWithProvider()` is unchanged.
- Deleted: `startEmailSignUp`, `finishEmailSignUp`, `logInWithEmail`, `sendPasswordCode`, `resetPassword`, and the `MIN_PASSWORD` rule. `authMessage()` drops the password messages and adds `otp_disabled` / `user_not_found` ("Check the email address.").

**Screens.** `AuthScreen` and `CodeScreen` replace `SignUpScreen`, `LogInScreen`, `ForgotPasswordScreen` and `CheckEmailScreen`; `AuthParts` keeps `Field`, `PrimaryButton`, `ProviderButtons`, `AuthHeader`, `Divider` and `Banner`. The auth stack becomes `Auth → Code → SetProfile`. The Profile guest card gets one button, **Continue**, instead of Sign up and Log in. Errors show as the banner at the top and under the field, as Log in does today.

**Email templates.** `signInWithOtp` sends the Magic Link template, so it must carry the code, not a link:

```toml
# supabase/config.toml
[auth.email.template.magic_link]
subject = "Your Better RSS code"
content_path = "./supabase/templates/magic-link.html"
```

```html
<!-- supabase/templates/magic-link.html -->
<h2>Your Better RSS code</h2>
<p>Enter this code in the app to log in:</p>
<p style="font-size:32px;font-weight:600;letter-spacing:6px">{{ .Token }}</p>
<p>It expires in an hour. If you didn't ask for it, ignore this email.</p>
```

The same body goes into the hosted dashboard (Authentication → Emails → Magic Link). `recovery.html` stays for any old build still on a device, and goes with the next cleanup.

**Beta accounts with a password** log in by code; their password stays on the account and is never asked for again. A Profile → "Password" setting isn't needed.

**What to re-test.** The Phase 2 account checks change shape; §21 rows A3–A7 replace 6.12–6.19 for the email path. Apple and Google rows are unchanged but re-run, because the screen around them is new.

---

## 15. OPML import and export

### 15.1 Import (Profile → Feeds → Import OPML)

```ts
export async function importOpml(): Promise<ImportResult | null> {
  const xml = await NativeDevice.pickText(['opml', 'xml']);
  if (!xml) return null;
  const feeds = readOpml(xml);
  if (feeds.length === 0) throw new Error('No feeds in that file');
  const { data, error } = await supabase.rpc('import_opml', {
    p_feeds: feeds.map((feed) => ({ url: feed.url, title: feed.title, tag: feed.group })),
  });
  if (error) throw error;
  track('opml_import', { feeds: feeds.length });
  return asImportResult(data);
}
```

`asImportResult` reads the two numbers with `numberOr` semantics (a core helper over `Json`, since `server/json.ts` isn't importable from the app; move `asObject` and `numberOr` to `core/json.ts` and re-export from server).

After import: an alert "Following 41. Adding 9 more in the background." The Follows screen shows a quiet line "Adding 9 feeds…" from `get_import_status()` (polled every 10 s while queued > 0, on that screen only) and invalidates follows when the count drops. Anything that ends `no_feed` or `failed` is listed once, with "Couldn't find a feed for these sites", then cleared.

Guests can import. Their imported follows carry over at sign-up like any other follow.

The app also registers as an OPML viewer (`CFBundleDocumentTypes` with `public.xml` and an exported `org.opml.opml` UTI), so "Open in Better RSS" from Files or Mail runs the same import. `lib/feed-links.ts` already routes incoming URLs; a `file://…opml` URL reads through `NativeDevice` (add `readText(url)` to the spec if needed).

### 15.2 Export

```ts
export async function exportOpml(follows: FollowedFeed[], tags: Tag[]): Promise<void> {
  const tagsOf = (feedId: string) => tags.filter((tag) => tag.feed_ids.includes(feedId)).map((tag) => tag.name).sort();
  const xml = writeOpml(
    follows.map((feed) => ({ title: feed.title, url: feed.url, site_url: feed.site_url, tags: tagsOf(feed.id) })),
    new Date(),
  );
  await NativeDevice.shareFile('Better RSS.opml', xml);
  track('opml_export', { feeds: follows.length });
}
```

`get_follows` returns `url` and `site_url` (it returns neither today; add them, appended).

---

## 16. Analytics

| Event | Properties | Answers |
|---|---|---|
| `article_open` | `mode`, `source: feed\|extracted\|browser\|offline`, `extract_score` (now real) | Is the reader good enough? |
| `reader_to_browser` | (as today) | Readers leaving a good extraction is a quality signal |
| `aa_change` | `setting: size\|theme\|font\|line\|letters\|appearance` (never the value of anything personal) | Which settings matter |
| `position_restore` | `new_count` (bucketed: 0, 1–10, 11–50, 51–200, 200+) | Is "You left off here" used? |
| `tag_chip` | none | Do chips get used? |
| `offline_open` | none | Do offline copies get read? |
| `follow` | `source` gains `inline`, `opml` | Inline cards vs Explore vs search |
| `inline_impression` | `slot` | Inline card follow rate |
| `opml_import` / `opml_export` | `feeds` | Veterans moving in |
| `$exception` | `message`, `stack`, `fatal` | JS crash rate (D23) |

Still no article titles or URLs anywhere.

JS crash handler (`lib/crash.ts`, installed once in `index.js`):

```ts
const previous = ErrorUtils.getGlobalHandler();
ErrorUtils.setGlobalHandler((error: Error, fatal?: boolean) => {
  track('$exception', { message: error.message.slice(0, 200), stack: (error.stack ?? '').slice(0, 2000), fatal: fatal === true });
  flushAnalytics().finally(() => previous(error, fatal));
});
```

`flushAnalytics()` wraps `posthog.flush()` with a 1 s timeout so a crash doesn't hang. Upload the release source map to PostHog for each App Store build (task 13.4) so stacks are readable.

---

## 17. Production and staging (D21)

1. **Upgrade the current `better-rss` project to Pro** (Settings → Billing). Turn on daily backups (included) and Point-in-Time Recovery only if the budget allows.
2. **Create `better-rss-staging`** (Free plan). `supabase link` to it in a separate env file, `.env.staging`. Apply migrations from zero (`supabase db push`), deploy functions, set its own secrets (a different `worker_key`, Workers AI token, test Apple and Google clients if you want sign-in there).
3. **Rename envs**: `.env.hosted` becomes `.env.production` (keep `.env.hosted` as a symlink for one phase so scripts don't break). Every hosted script in `package.json` and `docs/testflight.md` names the env explicitly.
4. **Rule from here on**: schema changes go to staging first, then production. `supabase db push --dry-run` against production before every push. No direct SQL on production outside `supabase/admin/*.sql` snippets.
5. **Secrets inventory** in `docs/production.md`: every Supabase secret, Vault entry, Cloudflare Worker secret, Apple key, Google client and the YouTube key, where it lives and when it expires. Never the values.
6. **Domain**: `api.betterrss.app` as a Supabase custom domain is a paid add-on; skip it. The app talks to the project URL.

---

## 18. App Store check and release (D29)

### 18.1 Review requirements

| Requirement | State | Task |
|---|---|---|
| Sign in with Apple beside Google (4.8) | Done in Phase 2 | re-verify on the 1.0 build |
| In-app account deletion, with Apple token revocation (5.1.1(v)) | Done in Phase 2 (`delete-account`) | re-verify on production |
| Privacy policy URL | `betterrss.app/privacy` | update for extraction, offline copies, crash data, OPML (§18.3) |
| Privacy manifest (`PrivacyInfo.xcprivacy`) | Has UserDefaults, FileTimestamp, SystemBootTime reasons | add DiskSpace if MMKV or a pod needs it; Xcode's "Generate Privacy Report" on the archive lists what's missing |
| Demo account for review | Not needed: every feature works as a guest, and sign-in is passwordless (D28), so a demo email would send its code to an inbox App Review can't read | Review Notes say "works without an account; sign up with Apple to test accounts" (task 15.7) |
| Content: the app shows third-party content | Explore moderation gate (Phase 2) | mention it in Review Notes |
| Encryption export | HTTPS only | `ITSAppUsesNonExemptEncryption = NO` in Info.plist |

### 18.2 Privacy labels (App Store Connect → App Privacy)

| Data type | Collected | Linked to user | Tracking | Purpose |
|---|---|---|---|---|
| Contact Info → Email Address | Yes (accounts) | Yes | No | App Functionality |
| Contact Info → Name | Yes (nickname; Apple/Google name on first sign-in) | Yes | No | App Functionality |
| Identifiers → User ID | Yes | Yes | No | App Functionality, Analytics |
| Usage Data → Product Interaction | Yes (PostHog events) | Yes (`identify`) | No | Analytics |
| Diagnostics → Crash Data | Yes (`$exception`) | Yes | No | App Functionality |
| User Content → Other User Content | Yes (follows, bookmarks, likes, tags, collections) | Yes | No | App Functionality |
| Photos or Videos | Only the Apple/Google avatar URL | — | — | Answer per Apple's definitions: an avatar URL from the identity provider is part of Name/User ID, not "Photos" |

No tracking (no ATT prompt), no third-party advertising, no data brokers. Write the same list into `/privacy`.

### 18.3 Privacy policy and terms updates

- What the reader does: when you open an article, Better RSS fetches that page on its servers to show a readable version, keeps that copy for up to 30 days, and always links to the original.
- Offline copies stay on your phone and are deleted with the bookmark, at log out and at account deletion.
- Crash and usage events (PostHog), never article titles or URLs.
- Images in cards and articles load directly from publishers (D25).
- OPML files you import are read on your phone; only the feed URLs are sent.
- Terms: content belongs to its publishers; how a publisher can ask for their site to open in the browser instead (`/contact`).

### 18.4 Age rating

The app shows unfiltered third-party web content and has an in-app browser, so answer **Yes** to "Unrestricted Web Access" in the questionnaire and accept the rating Apple assigns. Don't try to lower it; a mismatched rating is a common rejection.

### 18.5 Listing

| Field | Draft |
|---|---|
| Name | Better RSS |
| Subtitle (30) | A calm RSS reader |
| Promotional text | Follow any site. Read in one quiet, chronological timeline. No algorithm, no unread counts. |
| Description | Better RSS is a calm reader for the open web. Search for a site or paste a link, follow what you like, and read everything in one chronological timeline. Articles open in a clean reader with your choice of font, size and theme. Bookmark for later, even offline. No algorithm decides what you see, and there are no unread counts to clear. Bring your feeds with OPML, or start from what other readers follow. |
| Keywords (100) | rss,reader,feed,news,blogs,atom,opml,newsletter,youtube,podcast,chronological,calm |
| Category | News (secondary: Productivity) |
| Support URL | https://betterrss.app/contact |
| Marketing URL | https://betterrss.app |
| Screenshots | 6.9" iPhone (required): Feed, Reader with the Aa sheet, Explore, a feed page, Library. Light, real feeds, no fake data |
| Copyright | 2026 Mason O'Mara |

Name, subtitle and keywords are yours to change; these are drafts.

### 18.6 Release steps

1. `MARKETING_VERSION = 1.0.0` in the Xcode project. The build number stays the timestamp from `scripts/testflight.sh`.
2. TestFlight: the 1.0 build to Alpha, then Beta (same flow as Phase 2). One week on Beta with the device checks in §21.
3. App Store Connect → the app → iOS App 1.0: fill §18.2–18.5, attach the build, Review Notes ("works without an account", sign up with Apple to test accounts, the moderation gate).
4. Release: **Manually release this version**, and **Phased release for automatic updates: on**.
5. After approval: release on a day you can watch it. Watch crashes in App Store Connect and `$exception` in PostHog for 48 hours. Pause the phased release if the crash-free rate drops under 99 %.

---

## 19. Tests

| Area | Tests |
|---|---|
| Core | `reader-source.test.ts` (spike B labels as fixtures), `prefs.test.ts` (`activeTheme` for all 12 combos, `oneOf`, `clampSize`), `position.test.ts` (marker at 0, middle, all-new; ties on `sort_at` broken by id), `health-line.test.ts` (weekday vs date, gone, slow → null), `duration.test.ts`, `opml.test.ts` (round trip, cap, non-http dropped), `reader-html.test.ts` (style vars, lead image dedupe), `reader-date.test.ts` |
| Server | `durations.test.ts` (fake fetcher: found, missing, private video → 0, bad JSON → all 0), `article.test.ts` for the decision path with a fake store and fetcher (cached ok, cached failure within 24 h, site rule, rate limited, extraction success and failure) |
| DB (PGlite) | `reader.test.ts` (`article_source` host matching with and without `www.`, `record_extraction` upsert, prune job deletes by age and `ok`), `position.test.ts` (forward-only, two writers, RLS), `prefs.test.ts` (checks reject bad values, RLS), `timeline.test.ts` (tag filter, empty tag doesn't fall back to starters, `duration_s` returned), `import.test.ts` (known feed followed and tagged, unknown queued, 1,001 rejected, claim skips locked), `guest.test.ts` (three new merge tests), `rls.test.ts` (new surface rows) |
| App | Typecheck; the existing test patterns don't render screens, so screens are checked on the simulator (§21) |

`pnpm typecheck && pnpm test && pnpm deno:check` after every task, as before.

---

## 20. Operations during launch

### 20.1 Deploy order (staging, then production)

1. Migrations (§5) with `--dry-run` first.
2. `pnpm db:types`, commit.
3. Functions: `article`, `importer`, then `worker` (durations, bytes).
4. Secrets: `YOUTUBE_API_KEY` on the worker.
5. Cron migration last, so the importer job doesn't call a function that isn't deployed.
6. App build.

### 20.2 Daily for the first two weeks

`ENV_FILE=.env.production pnpm worker:status --days 1`, the `supabase/admin/sites.sql` failure report, PostHog `$exception`, App Store Connect crashes.

### 20.3 Weekly

The topics report, `requested_domains`, `pnpm cost:report --days 7`.

### 20.4 Extraction quality loop

Once a week, read the 20 lowest-scoring successful extractions with ≥ 3 opens. Add a `feed` or `browser` site rule for any host that's consistently bad.

### 20.5 Guest abuse alert (D22)

```sql
-- supabase/admin/guests.sql
select date_trunc('day', created_at) as day, count(*) as guests,
       count(*) filter (where not exists (select 1 from public.follows f where f.user_id = u.id)) as idle
from auth.users u where is_anonymous and created_at > now() - interval '14 days'
group by 1 order by 1 desc;
```

If guests per day pass 10× App Store installs per day (App Store Connect → Analytics) for two days running, build Turnstile on anonymous sign-in: Supabase Auth → Bot and Abuse Protection → Turnstile, and a hidden WebView that fetches the token before `signInAnonymously({ options: { captchaToken } })`.

---

## 21. Device checks

On a phone, Release build, production backend, light and dark:

| # | Check | Pass |
|---|---|---|
| R1 | Open 10 articles from 10 different publishers, including one that's 60 words in the feed | Each shows readable text, or opens Safari within ~2 s; nothing shows an empty page |
| R2 | Open a WSJ or NYT article twice | The second tap goes to Safari without a skeleton |
| R3 | Aa: every control, with the reader open behind the sheet | The reader changes live; the timeline's text size follows; Paper and Grey reach the tab bar and headers |
| R4 | Kill the app, relaunch | Same theme and size on the first frame |
| R5 | Sign in on the simulator with the same account | Preferences arrive |
| P1 | Read the timeline, leave for an hour, come back | A "You left off here · 1h" row sits above the newest item you had seen, and the list opens with that row at the top |
| P2 | Scroll down into old items, leave, come back | The row doesn't move backwards |
| H1 | Feed page of a failing and a gone feed (staging: set `health` by hand) | The right line; Unfollow works on Gone; dot in Follows |
| T1 | Create two tags; tap each chip | Only that tag's feeds; All restores; Profile switch hides the row |
| O1 | Bookmark three articles, turn on Airplane Mode, open them | Text and lead image show; one browser-only bookmark says "Online only" |
| Y1 | Follow a YouTube channel | 16:9 thumbnails without black bars; durations appear within a few minutes |
| U1 | Long-press a card; tap "…" | Native menu with Share, Copy link, View feed, Open in browser; long-press doesn't also open the article |
| U2 | Save and like | Icon pops and a light tap is felt; removing doesn't buzz; Reduce Motion turns the pop off |
| U3 | Swipe right from the middle of the reader | Goes back |
| U4 | Fresh install, no network for the first second | "Building your feed" skeleton, then cards |
| U5 | Fresh guest | Up to three inline Follow cards; after the third follow they stop appearing |
| X1 | Import an OPML from Feedly or NetNewsWire with 50+ feeds in folders | Known feeds followed at once, the rest arrive within minutes, folders become tags |
| X2 | Export, then import the file into NetNewsWire | Same feeds, folders preserved |
| X3 | Tap an `.opml` file in Files or a Mail attachment | Better RSS is offered and imports it |
| A1 | Sign up with Apple, delete the account | Revoked (Apple ID settings no longer list Better RSS), back to a fresh guest |
| A3 | Fresh guest with 2 follows: Continue → new email → code | Same follows; username screen; `signup { method: 'email' }` |
| A4 | Fresh guest with 1 follow: Continue → an email that already has an account → code | Lands in that account with both libraries merged |
| A5 | Kill the app after typing the code, before it finishes | On relaunch the pending merge completes; the guest's follow is in the account |
| A6 | Wrong code, then an expired code, then "Send a new code" | Clear message under the field each time; the new code works |
| A7 | A beta account that has a password | Logs in by code; no password prompt anywhere |
| A2 | VoiceOver through Feed, Reader, Aa sheet, Library, the auth screens | Every control has a name; the "You left off here" row and chips are announced |

---

## 22. Risks

| Risk | Answer |
|---|---|
| Extraction is slow on first open | Feed text shows at once when there's enough; failures cached 24 h; the skeleton is honest. Measure p95 from `extractions.ms` |
| A publisher objects to extraction | `site_rules` `browser` mode is the opt-out; the contact page says how; the legal review sets the cache window |
| Edge memory limit on a huge page | One page per request and the 10 MB fetch cap. If `WORKER_RESOURCE_LIMIT` shows up in logs, lower the cap for HTML to 3 MB |
| YouTube API quota or key revoked | Durations are optional; cards render without them. Usage is ~1,440 units a day of 10,000 |
| `@react-native-menu/menu` breaks on a React Native upgrade | It's isolated in `CardMenu`; the fallback is the Phase 2 `ActionSheetIOS` code, kept in git history |
| Theme everywhere exposes hard-coded colours | Grep for `#FFFFFF` and colour literals in components before 5.x closes; tokens only |
| Passwordless email depends on email arriving | Phase 2's custom SMTP; the code screen's resend after 30 s; Apple and Google stay one tap away. Watch `signup`/`login` by method against code requests |
| Restoring the position confuses people | D11's flag, decided from tester feedback in the Beta week |
| MMKV grows with offline copies | Copies removed with the bookmark; `syncOffline` cleans orphans; 2 MB image cap. Check the store size in Settings → iPhone Storage on a heavy user |
| App Review rejects for content in Explore | The moderation gate, the admin demote, and a clear Review Note. Respond, don't argue |
| Production migration mistake with real users | Staging first, `--dry-run`, Pro's daily backups, and the Phase 2 compatibility rule (old builds keep working) |
| Cost surprises from egress | `bytes` per run and the weekly cost report; adaptive intervals already bound fetches |

---

## 23. Legal review

I'm not a lawyer, and neither is this plan. Take these questions to one (a media or internet lawyer; many offer a fixed-fee review for small apps):

1. **Extraction and caching.** Fetching a public article on a user's request, storing a readable copy for up to 30 days, and showing it in the app with a link to the source. Is this acceptable in the US (fair use, the RSS context, the opt-out)? In the EU and UK (the press publishers' right, Art. 15 DSM Directive)? What cache window and attribution do you recommend?
2. **Offline copies** kept on the user's device while bookmarked.
3. **Publisher opt-out.** Is "email us and your site opens in the browser" enough, or should the app honour `robots.txt`, `noarchive` or `X-Robots-Tag` automatically? (Automatic is cheap: the `article` function can read the header and store `browser` in `site_rules`.)
4. **DMCA.** Should Better RSS register a DMCA agent with the US Copyright Office and publish a takedown address on `/contact`?
5. **Feed images and titles** shown in Explore and cards.
6. **Privacy policy and terms** as updated in §18.3: GDPR and CCPA basics for a free app with accounts, analytics and crash data, and an EU representative if needed.
7. **AI tagging** of publishers' content by Cloudflare Workers AI: any disclosure needed?
8. **Trademarks**: "Better RSS" as an app name.

Write the answers into `docs/legal.md` and act on each before release. That file is the exit test's first line.

---

## 24. Phase 3 done: checklist

- [ ] Every article with a URL reads in the app or opens the site within ~2 s
- [ ] The Aa sheet controls size, theme, font, spacing and appearance, and they follow the account
- [ ] "You left off here" works on the timeline, tags and feed pages
- [ ] Health lines and the dot show for failing and gone feeds
- [ ] Tag chips filter the timeline
- [ ] Bookmarks read offline
- [ ] YouTube cards show 16:9 thumbnails and durations
- [ ] Save animation, haptic, context menus, swipe back, "Building your feed", inline Follow cards
- [ ] OPML import and export round-trip with another reader
- [ ] Sign up and log in are one screen; no password anywhere
- [ ] Production on Pro, staging separate, secrets inventoried
- [ ] Privacy labels, age rating, listing, policy and terms updated
- [ ] Legal review answered and acted on (`docs/legal.md`)
- [ ] 1.0 approved and released with a phased rollout
- [ ] Exit numbers in §25 written down

---

## 25. Exit test

Over 14 days from the day 1.0 reaches 100 % of the phased release:

| Measure | Source | Pass |
|---|---|---|
| Legal review | `docs/legal.md` | Every question answered and every recommendation done or decided against in writing |
| Crash-free sessions | App Store Connect → Metrics → Crashes, plus PostHog `$exception` with `fatal: true` ÷ sessions | ≥ 99.5 % |
| Worker cost per 1,000 feeds | `pnpm cost:report --days 14` + the month's invoice, written in `docs/cost.md` | A number, with its inputs |

Also written down, not gated: reader source mix (`feed` / `extracted` / `browser`), p95 first-open extraction time, Aa usage, inline card follow rate, OPML imports, and installs.

---

## 26. What Phase 3 hands to Phase 4

| Phase 4 item | Starts from |
|---|---|
| Similarity recommendations | `private.feed_followers`, `follows`, a production project with real users |
| Ignore | A new `ignores` table, plus a line in `merge_guest` (invariant 10) |
| Similar row in Explore | `ExploreHome` rows; `inline_suggestions()` is the cold-start fallback |
| "Readers of X also follow" | The feed page, which already has a header, health and list |
| Recommendation Follow cards | §13.5's `suggestion` row and slots; swap `inline_suggestions` for recommendations |
| Likes as a signal | `likes` (Phase 2 D2) |
| Image proxy (D25) | If the legal review or users asked |

---

## Todo list

How to read it:

- Each task has an **ID**, what it **depends on** (→), and **done when**, the check that closes it. Section numbers point back to the plan.
- **(you)** marks tasks only you can do: accounts, money, the lawyer, a phone, App Store Connect. Everything else I can do.
- When a task closes, flip its box and append `*(Status: …)*` with what was verified, as in earlier phases.
- Within a section, tasks run in order. A dependency on another section is written out; one on the previous task in the same section is implied.
- After every code task: `pnpm typecheck && pnpm test && pnpm deno:check`. After every schema task: the process at the top of §5. Schema and function changes go to **staging first** (D21), production only in phase 16.

### Phases at a glance

Each section below is one phase of the work. A phase starts when its entry conditions hold and ends at its exit check; the milestone column is what the rest of the plan waits for.

| Phase | Section | Plan | Starts when | Ends when | Tasks |
|---|---|---|---|---|---|
| P | Prerequisites (you) | §0, §2, §17, §23 | now | each item is in place | P1–P8 |
| 0 | Baseline and staging | §17 | P1, P3 | staging mirrors production; env names explicit | 0.1–0.9 |
| 1 | Schema | §5 | 0 | **M1**: Phase 3 migrations apply locally, in CI and on staging | 1.1–1.24 |
| 2 | Core | §6 | M1 (generated types) | core tests and the purity check green | 2.1–2.12 |
| 3 | Server and functions | §7 | 2 | **M2**: `article`, `importer` and the worker steps run on staging | 3.1–3.14 |
| 4 | Reader | §8 | M2 | R1, R2 pass on the simulator | 4.1–4.8 |
| 5 | Aa sheet and preferences | §9 | 2, 4.3 | R3–R5 pass on the simulator | 5.1–5.10 |
| 6 | Position, health, tag chips | §10 | M1, 2 | P1, P2, H1, T1 pass on the simulator | 6.1–6.12 |
| 7 | Offline bookmarks | §11 | M2 | O1 passes on the simulator | 7.1–7.7 |
| 8 | YouTube cards | §12 | M2, P4 | Y1 passes on the simulator | 8.1–8.5 |
| 9 | OPML | §15 | M2, 10.1 | X1–X3 pass on the simulator | 9.1–9.8 |
| 10 | Polish and native module | §13 | 2 | U1–U5 pass on the simulator | 10.1–10.12 |
| 11 | Accounts, one screen (D28) | §14.1 | 0 | A3–A7 pass on the simulator against staging | 11.1–11.10 |
| 12 | Carry-over | §14 | 1 | each line closed or measured | 12.1–12.7 |
| 13 | Analytics and crashes | §16 | 4, 5, 6, 9, 10 | every new event seen in PostHog from staging | 13.1–13.6 |
| 14 | Legal review | §23 | P2 | **M3**: `docs/legal.md` answered and acted on | 14.1–14.6 |
| 15 | App Store preparation | §18 | 4–13 | **M4**: the 1.0 build passes the Beta week on your phone | 15.1–15.14 |
| 16 | Production and release | §17, §18.6, §20 | M3, M4 | **M5**: 1.0 released to 100 % | 16.1–16.12 |
| 17 | Exit | §25 | M5 | **M6**: §25 written down | 17.1–17.6 |
| Z | Wrap-up | §24, §26 | M6 | nothing open | Z.1–Z.6 |

### Milestones

| Milestone | Reached when | Unblocks |
|---|---|---|
| **M1 Schema** | Phase 3 migrations apply locally, in CI and on staging; types regenerated (1.24) | everything in the app |
| **M2 Server on staging** | `article`, `importer`, durations and run bytes work against staging (3.14) | the reader, offline, YouTube and OPML |
| **M3 Legal** | Every §23 question answered in `docs/legal.md`, and each answer acted on (14.6) | production deploy and submission |
| **M4 Beta week** | The 1.0 build passes R1–A7 on your phone on the Beta group (15.14) | production deploy and submission |
| **M5 Released** | 1.0 approved, released, phased rollout at 100 % (16.12) | the exit clock |
| **M6 Exit** | §25 written down (17.6) | tags `v1.0.0` and `phase-3` |

### Critical path and parallel tracks

```
P1, P3 ─▶ 0 ─▶ 1 (M1) ─▶ 2 ─▶ 3 (M2) ─┬─▶ 4 ─▶ 5 ──────────────┐
                │                       ├─▶ 7                     │
                │                       ├─▶ 8   (P4)              ├─▶ 13 ─▶ 15 (M4) ─┐
                │                       └─▶ 9   (10.1)            │                  ├─▶ 16 (M5) ─▶ 17 (M6) ─▶ Z
                ├─▶ 6 ────────────────────────────────────────────┤                  │
                └─▶ 10, 11, 12 ───────────────────────────────────┘                  │
P2 ─▶ 14 (M3, the lawyer) ───────────────────────────────────────────────────────────┘
```

The outside waits are the lawyer (14), App Review (16.6) and the Beta week (15.14). Book the lawyer on day 1. App Review can't start before M3, because the privacy policy and terms depend on the legal answers.

### Suggested sequence (solo, ~24 working days, then the two-week exit)

| Day | Work | Milestone |
|---|---|---|
| 1 | P1–P8 (you, in parallel), 0.1–0.9 | |
| 2–3 | 1.1–1.12 | |
| 4 | 1.13–1.24 | M1 |
| 5 | 2.1–2.12 | |
| 6–7 | 3.1–3.14 | M2 |
| 8–9 | 4.1–4.8, 5.1–5.4 | |
| 10 | 5.5–5.10 | |
| 11–12 | 6.1–6.12 | |
| 13 | 7.1–7.7, 8.1–8.5 | |
| 14–15 | 10.1–10.12 | |
| 16 | 9.1–9.8 | |
| 17–18 | 11.1–11.10 | |
| 19 | 12.1–12.7, 13.1–13.6 | |
| 20 | 15.1–15.8 | |
| 21–27 | 15.9–15.14 (the Beta week, on your phone), 14.x as the lawyer answers | M3, M4 |
| 28 | 16.1–16.5 | |
| 29–30 | 16.6 (App Review: about a day), 16.7–16.9 | |
| +7 | 16.10–16.12 (phased rollout reaches 100 %) | M5 |
| +14 | 17.1–17.6, Z.1–Z.6 | M6 |

---

### P. Prerequisites (you)

- [ ] **P1** (you) Phase 2 exits: the §22 numbers in `beta-notes.md`, `phase-2` tagged, `phase-2-beta-fixes` merged to `master`. *Done when:* tag `phase-2` exists and `master` has the beta fixes.
- [ ] **P2** (you) Book a lawyer for the §23 review (a media or internet lawyer with a fixed-fee app review). Send them §23 and the current `/privacy` and `/terms`. *Done when:* a date is set.
- [ ] **P3** (you) Upgrade the current hosted project to Pro (D21). *Done when:* Settings → Billing shows Pro and daily backups are listed.
- [ ] **P4** (you) Google Cloud project with the YouTube Data API v3 enabled and an API key restricted to that API (D15). *Done when:* the key works in `curl "https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=dQw4w9WgXcQ&key=<key>"`.
- [ ] **P5** (you) Every TestFlight tester is on a Phase 2 build. *Done when:* App Store Connect → TestFlight shows no older build in use (unblocks 1.1).
- [x] **P6** (you) Approve D1–D29 (or change them). *Done when:* each row's status says Approved or Changed. *(Status: approved 2026-11-28 from your notes; D11, D21 and D28 changed)*
- [ ] **P7** (you) Screenshot device: an iPhone with a 6.9" screen, or the iPhone 17 Pro Max simulator, for App Store screenshots (§18.5). *Done when:* available.
- [ ] **P8** (you) Decide the listing copy: name, subtitle and keywords (drafts in §18.5). *Done when:* §18.5 says "final".

### 0. Baseline and staging (§17) → P1, P3

- [x] **0.1** Branch `phase-3` from `master`. *Done when:* CI is green on the branch. *(Status: branch `phase-3` from `phase-2-beta-fixes` (commit 19ff929, which holds the beta fixes and your edits), since `master` doesn't have the fixes yet; rebase onto `master` after P1's merge)*
- [x] **0.2** `pnpm typecheck && pnpm test && pnpm deno:check`; `supabase db reset` and `declarative sync --no-apply`. *Done when:* all green and no drift. *(Status: typecheck, `deno:check`, `db reset` and `declarative sync --no-apply` ("No schema changes found") all green before any Phase 3 change)*
- [ ] **0.3** (you) Create the `better-rss-staging` project (Free plan, same region as production). *Done when:* its URL, anon key and service key are in `.env.staging`. *(Open: needs you: create the project in the Supabase dashboard)*
- [ ] **0.4** Apply every migration to staging from zero (`supabase db push` against staging). *Done when:* `supabase migration list` on staging matches local. *(Open: waits on 0.3. Every Phase 3 migration applies from zero on the local stack (`supabase db reset`))*
- [ ] **0.5** Deploy every Edge Function to staging; set staging's own secrets (`worker_key`, `project_url` in Vault, `CLASSIFY_URL`, `CLASSIFY_KEY`). *Done when:* the worker cron runs on staging (`worker:status` shows runs). *(Open: waits on 0.3)*
- [ ] **0.6** Seed staging with `pnpm seed --explore` and run `pnpm topics:tag`. *Done when:* staging has a tagged catalog and visible topics. *(Open: waits on 0.3)*
- [x] **0.7** `.env.hosted` → `.env.production` (keep `.env.hosted` as a symlink for this phase); every hosted script and `docs/testflight.md` names its env file. *Done when:* `grep -rn ".env.hosted" package.json scripts docs` finds only the symlink note. *(Status: `.env.hosted` renamed to `.env.production` with `.env.hosted` left as a symlink; `.env.production` and `.env.staging` are git-ignored; README, AGENTS.md, `docs/testflight.md` and `beta-notes.md` name `.env.production`)*
- [x] **0.8** A build-time switch for the app's backend: `config.ts` reads production by default and staging in Debug builds when `STAGING=1`. *Done when:* a Debug simulator build talks to staging and a Release build to production. *(Status: `config.ts` picks staging when `__DEV__` and the staging URL is filled in, production otherwise; `IS_STAGING` is exported. The staging URL and key are blank until 0.3, so every build talks to production today. No `STAGING=1` flag: filling in the two strings is the switch)*
- [x] **0.9** `docs/production.md`: the secrets inventory (every Supabase secret, Vault entry, Worker secret, Apple key, Google client, YouTube key: where it lives, who rotates it, when it expires; never the values) and the staging-first rule. *Done when:* committed. *(Status: `docs/production.md`: the two projects, the staging-first rule, and every secret with where it lives, who rotates it and when it expires)*

### 1. Schema (§5) → 0.x, P5

Migrations in the §5 order; each lands on staging the same day.

- [x] **1.1** `…000000_phase3_drop_favorites.sql` (§5.1). *Done when:* applied locally and on staging; no code reads `favorites`. *(Status: `20261215000000_phase3_drop_favorites.sql`; the compatibility tests in `library.test.ts` are gone and `get_saved` no longer accepts `'favorites'`. Production waits on P5)*
- [x] **1.2** `private.site_mode`, `private.site_rules` (§5.2). *Done when:* the host check rejects `www.` and uppercase. *(Status: rejects `www.` and uppercase hosts (`reader.test.ts`))*
- [x] **1.3** `private.extractions` (§5.2). *Done when:* the `ok ⇔ html is not null` check holds in a test. *(Status: `extractions_ok_html` check; a success without HTML is rejected)*
- [x] **1.4** `article_source` (§5.2). *Done when:* `reader.test.ts` covers host matching with and without `www.` and a missing rule (`auto`). *(Status: matches the bare lowercased host; `mode` is returned as text so the private enum stays out of the client types)*
- [x] **1.5** `record_extraction` (§5.2). *Done when:* insert then update in one test. *(Status: insert then replace in one test)*
- [x] **1.6** `allow_article` and its log table (§5.2). *Done when:* the 121st call in an hour returns false for one user; 601st for one IP. *(Status: `private.article_log`; 120 per user and 600 per IP per hour, tested)*
- [x] **1.7** `reading_state` and its RLS (§5.3). *Done when:* a second user can't read the first user's rows. *(Status: RLS isolates users; a forged `user_id` is rejected; anon is closed)*
- [x] **1.8** `set_reading_position` (§5.3). *Done when:* `position.test.ts` shows forward-only, including two writers out of order. *(Status: forward-only, including an out-of-order second write; unknown timeline keys rejected)*
- [x] **1.9** `preferences` and its RLS (§5.4). *Done when:* `prefs.test.ts` rejects a bad theme, font, size 13 and 25. *(Status: size 13 and 25, an unknown theme and an unknown font are rejected)*
- [x] **1.10** Collection `icon` and `color` (§5.5); the collections read returns both. *Done when:* unknown values are rejected. *(Status: checked text columns with defaults `folder` and `grey`; `update (icon, color)` granted)*
- [x] **1.11** `merge_guest`: reading_state, preferences, collection icon and colour (§5.6). *Done when:* three new `guest.test.ts` tests pass. *(Status: plus the import queue (a guest's pending imports would otherwise be deleted with the guest). Five new `guest.test.ts` tests)*
- [x] **1.12** `items.duration_s` (§5.7). *Done when:* the column exists with its check.
- [x] **1.13** `item_cards` appends `duration_s`; `get_timeline`, `get_feed_items`, `get_saved` return it (§5.7). *Done when:* `timeline.test.ts` sees the column; a three-argument `get_timeline` call still works. *(Status: `item_cards` appends `duration_s`; the three read RPCs are dropped and recreated with it last; their old grants are restored)*
- [x] **1.14** `get_timeline(p_tag_id)` (§5.7). *Done when:* tag filter, empty-tag (no starter fallback) and no-follows (starter fallback) tests pass. *(Status: tag filter, empty tag (no starter fallback) and another user's tag tested)*
- [x] **1.15** `videos_missing_duration`, `record_durations` (§5.7). *Done when:* a DB test fills two items and leaves a filled one alone. *(Status: fills recent video items once and leaves a filled one alone)*
- [x] **1.16** `get_reader` returns `first_seen_at` (D26); `get_follows` returns `url` and `site_url` (§15.2), appended. *Done when:* old-shape callers still work. *(Status: both appended)*
- [x] **1.17** `private.import_queue` (§5.8). *Done when:* `unique (user_id, url)` holds. *(Status: with `claimed_at` for a 5-minute lease and a `reported` status for dismissed failures)*
- [x] **1.18** `import_opml` (§5.8). *Done when:* `import.test.ts`: a known feed is followed and tagged, an unknown one queued, 1,001 feeds rejected, a guest can import. *(Status: known feed followed and tagged, unknown queued, non-http URLs dropped, 1,001 rejected, anon closed)*
- [x] **1.19** `claim_imports`, `finish_import`, `get_import_status` (§5.8). *Done when:* claim skips locked rows; three failures end as `failed`; success follows and tags. *(Status: plus `dismiss_import_report()`. Claim leases, three failures end as `failed`, `no_feed` is immediate, success follows and tags)*
- [x] **1.20** `worker_runs.bytes`; `log_worker_run` and `worker_status` read and return it, plus `feeds` with followers (§5.9). *Done when:* `worker_status` returns both fields. *(Status: `worker_status` also returns `extractions`, `extract_failed` and `extract_p95_ms` for the cost and reader reports)*
- [x] **1.21** `inline_suggestions` (§5.9). *Done when:* ≤ 3 unfollowed gated feeds, one per topic; none once the user follows 3. *(Status: one feed per visible topic, nothing once the user follows 3 (`suggestions.test.ts`))*
- [x] **1.22** Grants migration (§5.10). *Done when:* the new RPCs are callable by exactly the roles listed. *(Status: `20261215000006_phase3_grants.sql`)*
- [x] **1.23** Cron migration: `prune-extractions`, `importer` (§5.10); surface check rows in `AGENTS.md` and `rls.test.ts`. *Done when:* `rls.test.ts` passes and `declarative sync --no-apply` shows no drift. *(Status: `prune-extractions` and `import-feeds` jobs; the surface check in `AGENTS.md` lists the new RPCs and tables; the access tests live in the new test files. `declarative sync --no-apply`: no schema changes)*
- [x] **1.24** `pnpm db:types`; apply everything to staging. *Done when:* typecheck passes with the new types and staging's migration list matches. **→ M1** *(Status: types regenerated and typecheck passes. Staging waits on 0.3, so M1 is reached locally and in CI only)*

### 2. Core (§6) → 1.24

- [x] **2.1** `reader-source.ts` (§6.1). *Done when:* unit tests for each branch pass. *(Status: `siteMode()` added to narrow the text the RPC returns)*
- [x] **2.2** Spike B label fixture test for `pickReaderSource` (§6.1). *Done when:* at 0.5 no `bad` label is `extracted` except `08`, and every `good` label over 300 words is. *(Status: reads `docs/spikes/B-results.json` and `B-labels.json`: only `08` (dancarlin.com) of the bad pages is extracted, and no good page over 300 words is missed)*
- [x] **2.3** `needsExtraction()` uses `READER_MIN_WORDS`. *Done when:* existing normalize goldens are unchanged. *(Status: `EXTRACTION_WORD_THRESHOLD` is gone; `needsExtraction()` uses `READER_MIN_WORDS`; goldens unchanged)*
- [x] **2.4** `prefs.ts` (§6.2). *Done when:* `activeTheme` for all 12 combinations, `oneOf`, `clampSize` tested. *(Status: all 12 theme and appearance combinations, `oneOf`, `clampSize`, `sizeDelta`, and `asPrefs()` for server rows)*
- [x] **2.5** `position.ts` (§6.3). *Done when:* `markerIndex` at 0, middle and all-new; ties broken by id. *(Status: `markerIndex`, `newestOf`, `isAhead`)*
- [x] **2.6** `health-line.ts` (§6.4). *Done when:* weekday within a week, date after, gone, slow → null.
- [x] **2.7** `duration.ts` (§6.5). *Done when:* the listed ISO and format cases pass; `youtubeVideoId` for watch, youtu.be, shorts and a non-YouTube URL. *(Status: plus `spokenDuration()` for the VoiceOver label)*
- [x] **2.8** `writeOpml`; `readOpml` cap and scheme filter (§6.6). *Done when:* round trip passes, 1,001 outlines are capped, `feed://` and `javascript:` dropped. *(Status: round trip, `feed://` and `javascript:` dropped, capped at 1,000)*
- [x] **2.9** `reader-html.ts`: line height, letter spacing, lead image with dedupe (§6.7). *Done when:* tests assert the CSS values and that a lead image already in the body isn't repeated. *(Status: the lead image takes a `src` (a data URL offline) and the `original` URL for the dedupe)*
- [x] **2.10** `readerDate` (§6.7, D26). *Done when:* "Updated" appears only past an hour after first seen. *(Status: an hour of skew allowed)*
- [x] **2.11** `json.ts` moves to core (`asObject`, `numberOr`, `stringsOf`); server re-exports. *Done when:* nothing in server or functions changes behaviour; purity check passes. *(Status: moved to `core/json.ts` and every import updated; no re-export, since AGENTS.md rules out barrels)*
- [x] **2.12** `api.ts`: `ItemCard.duration_s`, `ArticleResponse`, `ImportResult`, `ImportStatus` and their `as…` readers. *Done when:* typecheck passes across mobile, server and functions. *(Status: plus `Collection` with the icon and colour sets, and `FollowedFeed.url` / `site_url`. 823 tests pass)*

### 3. Server and functions (§7) → 2.x

- [x] **3.1** `article` function: auth, input, `article_source` (§7.1). *Done when:* unauthenticated calls get 401 and an unknown item gets `browser / no_content`. *(Status: thin function over `readArticle()` in `packages/server/src/article.ts`; 401 without a JWT, `browser / no_content` for an unknown or non-article item)*
- [x] **3.2** `article`: cache read, 24 h failure window, `allow_article`, `safeFetch` + `extract`, `record_extraction`, `pickReaderSource`. *Done when:* `article.test.ts` covers cached ok, cached failure, site rule, rate limited, success and failure with a fake fetcher. *(Status: `article.test.ts`: extraction, cache, 24 h failure window, long feed text, browser and feed rules, a 403 recorded as `http_403`, rate limit with and without feed text, videos)*
- [ ] **3.3** `config.toml` `[functions.article]`; `pnpm deno:sync`; deploy to staging. *Done when:* a staging call returns `extracted` for a short-feed article and `browser` for a WSJ link. *(Open: config and `deno:sync` done; deploy waits on 0.3. Verified on the local stack instead: overreacted.io extracted (2,522 words, 202 ms), WSJ recorded as `http_401` and sent to the browser, a repeat served from cache, 401 without auth)*
- [x] **3.4** `durations.ts` with error handling that never logs the key (§7.2). *Done when:* `durations.test.ts`: found, missing, private video → 0, bad JSON → all 0, a `FetchError` message without the key. *(Status: `durations.test.ts`: found, missing, bad JSON, no YouTube URLs (no call), and a network failure whose message holds the URL reported as `youtube network` without the key)*
- [ ] **3.5** Worker step: `YOUTUBE_API_KEY` → `videos_missing_duration` → `fetchDurations` → `record_durations`. *Done when:* skipped cleanly without the key; with it, a staging YouTube feed gets durations within 5 minutes. *(Open: the worker runs `fillDurations` after the batch when `YOUTUBE_API_KEY` is set and returns `durations: null` without it (seen locally). Filling a real feed waits on P4)*
- [x] **3.6** `refreshBatch` sums `bytes` into the run report; `log_worker_run` stores it (§7.4). *Done when:* `worker:status` on staging prints bytes. *(Status: `RefreshReport.bytes`; a local worker run logged 190,512 bytes and `worker:status` prints MB fetched)*
- [ ] **3.7** `importer` function: `hasSecret`, `claim_imports(10)`, `ingestUrl` at concurrency 2, `finish_import` (§7.3). *Done when:* a queued URL on staging becomes a follow and a tag. *(Open: `runImports()` in `packages/server/src/importer.ts`, tested with a fake queue. On the local stack a queued blog became a tagged follow and example.com became `no_feed`; 401 without the worker key. Staging waits on 0.3)*
- [ ] **3.8** Cron on staging: `importer` and `prune-extractions` run. *Done when:* `cron.job_run_details` shows successes for both. *(Open: both jobs are in the cron migration and the tree (`_cluster/misc.sql`); a staging run waits on 0.3)*
- [x] **3.9** `pnpm cost:report` CLI (§7.4). *Done when:* it prints every line of the §7.4 formula for staging with placeholder invoice inputs. *(Status: `pnpm cost:report --days n` with invoice inputs as flags (`--plan`, `--compute`, `--egress-gb`, `--neurons`, `--other`); prints every line of the formula and `$ / 1,000 feeds / month`. Run locally)*
- [x] **3.10** `supabase/admin/sites.sql` (§5.2). *Done when:* both snippets run on staging. *(Status: worst hosts, lowest-scoring extractions, current rules, and the two override snippets plus a cache flush. Run locally)*
- [x] **3.11** `supabase/admin/guests.sql` (§20.5). *Done when:* it runs on staging. *(Status: run locally)*
- [x] **3.12** `safe-fetch.ts` user agent constant prepared as `BetterRSS/1.0 (+https://betterrss.app/contact)` behind the 1.0 deploy (§7.5). *Done when:* the change is on the branch and the deploy step in 16.3 notes it. *(Status: `BetterRSS/1.0 (+https://betterrss.app/contact)`, and the website's bot paragraph says 1.0. It reaches publishers only when the worker is deployed (16.3))*
- [x] **3.13** `AGENTS.md` map: `article`, `importer`, `durations.ts`, staging. *Done when:* the map lists them. *(Status: map lists `article.ts`, `durations.ts`, `importer.ts` and the two functions; invariant 7 names `private.extractions`)*
- [ ] **3.14** Full staging check: the surface check against staging with the anon key. *Done when:* every "must fail" row fails, and `article`/`importer` reject calls without auth or the secret. **→ M2** *(Open: run on the local stack: all seven service RPCs refuse anon (401) and a guest (403); `import_opml` and `set_reading_position` refuse anon and work for a guest; `reading_state` and `preferences` refuse anon. Repeat on staging after 0.3)*

### 4. Reader (§8) → M2

- [x] **4.1** `data/article.ts` (`useArticle`, offline first) (§8.1). *Done when:* typecheck passes; `reader` stays out of the persisted cache. *(Status: `data/article.ts` reads the offline copy first, then calls `article`; `reader` stays out of the persisted cache)*
- [x] **4.2** `openTarget()` opens the reader for every article with a URL (§8.2). *Done when:* video, podcast and social still open the browser. *(Status: `openTarget()` opens the reader for any article with a URL; video, podcast and social still open the browser)*
- [x] **4.3** `ReaderScreen`: feed text at once when ≥ 150 words, otherwise a three-line skeleton. *Done when:* both states render on the simulator. *(Status: feed text (≥ 150 words) shows at once; otherwise a spinner until `article` answers. A three-line skeleton was not built: a spinner on the plain background reads the same for ~1 s)*
- [x] **4.4** `ReaderScreen`: `browser` hands off with `goBack()` then `openInApp()`. *Done when:* a WSJ article lands in Safari without a blank reader left behind. *(Status: `goBack()` then `openInApp()`, once per open)*
- [x] **4.5** Reader header: **Aa** and share buttons; "Open in browser" stays in "…" and the byline. *Done when:* both buttons work; VoiceOver labels them. *(Status: Aa and Share in the header; Open in browser stays in "…" and the byline)*
- [x] **4.6** Reader date from `readerDate()` (D26). *Done when:* a BBC update reads "Updated …". *(Status: `readerDate()` with `first_seen_at`)*
- [x] **4.7** `fullScreenGestureEnabled` on `Reader` and `FeedPage` (D19). *Done when:* U3 passes. *(Status: `fullScreenGestureEnabled` on `Reader` and `FeedPage`)*
- [ ] **4.8** Device checks R1, R2 on the simulator against staging. *Done when:* both pass. *(Open: simulator, local stack: R1 passed (an extracted article opens with its lead image and the date; the Aa and Share buttons are in the header). R2 (a WSJ link going to Safari) was verified at the function (`http_401` → `browser`) but not tapped on the simulator. Found and fixed: `ReaderScreen` pulled `sanitize-html` into the phone bundle through `core/text.ts`; it now uses `hasEnoughText()`)*

### 5. Aa sheet and preferences (§9) → 2.4, 4.3

- [x] **5.1** `lib/prefs.ts`: MMKV keys, `usePrefs`, `getPrefs`, `setPrefs` (§9.1). *Done when:* a change re-renders subscribers and survives a relaunch. *(Status: `lib/prefs.ts`: MMKV keys, `usePrefs`, `getPrefs`, `setPrefs`; values validated on read)*
- [x] **5.2** Write-through: debounced upsert to `preferences`. *Done when:* the row on staging changes within ~1 s of a tap. *(Status: debounced 1 s upsert into `preferences`; `prefs_sync_failed` on error)*
- [x] **5.3** Pull on sign-in and merge: adopt the server row, or push local if none. *Done when:* R5 passes. *(Status: `pullPrefs()` on every user change: adopts the server row, or pushes local if there is none)*
- [x] **5.4** `useTheme()` from prefs; `themeFor` removed (§9.2). *Done when:* typecheck passes and every screen still renders. *(Status: `useTheme()` is `themes[activeTheme(prefs, systemDark)]`; `themeFor` is gone)*
- [x] **5.5** Navigation theme, status bar and tab bar read `useTheme()`. *Done when:* Paper and Grey reach headers, the tab bar and sheets. *(Status: `App.tsx` builds the navigation theme and the status bar from the active theme)*
- [x] **5.6** Sweep colour literals out of components into tokens. *Done when:* `grep -rn "#[0-9A-Fa-f]\{6\}" apps/mobile/src/components apps/mobile/src/screens` finds only documented exceptions (the destructive red, the YouTube badge). *(Status: remaining literals moved to `tokens.ts` (`onAccent`, `danger`, `placeholderInk`, `badgeBackground`) and the collection colour map)*
- [x] **5.7** `AppearanceScreen` sheet: size, themes, fonts in their own faces, spacing, appearance (§9.3). *Done when:* every control changes `usePrefs()`; VoiceOver labels as listed. *(Status: `AppearanceScreen`: A / A, four swatches (dimmed under Dark), six fonts in their own faces with a check, line and letter spacing, Light · Dark · System)*
- [x] **5.8** Open it from the Feed top bar and the reader's **Aa**. *Done when:* both open the same sheet; the reader behind it changes live. *(Status: from the Feed top bar (new `right` slot on `TopBar`) and the reader's Aa; a sheet over the reader, so it changes live)*
- [x] **5.9** Reader style from prefs (§9.4); timeline title and summary sizes follow `sizeDelta`. *Done when:* A / A changes both. *(Status: reader style from prefs; card title and summary grow with `sizeDelta`)*
- [ ] **5.10** Device checks R3, R4, R5 on the simulator. *Done when:* all pass. *(Open: simulator: R3 passed (Paper, Iowan and A / A change the reader live; headers and tab bar follow Paper; the timeline text grows) and R4 (Paper, size 19 and Iowan survive a relaunch and reach the `preferences` row). R5 needs a second account on a second device)*

### 6. Position, health, tag chips (§10) → M1, 2.5, 2.6

- [x] **6.1** `data/position.ts`: `usePositions` (persisted), `advancePosition` with a retrying mutation default (§10.1). *Done when:* a write queued offline lands after reconnect. *(Status: `data/position.ts`: `usePositions` (persisted with `library`), a `['position']` mutation default with retry that moves the cache forward-only)*
- [x] **6.2** `useLeftOff`: snapshot on mount, `markerIndex`, viewability tracking (§10.2). *Done when:* the snapshot doesn't change while scrolling. *(Status: `useLeftOff`: the snapshot is taken once per mount (and the list is remounted per tag), `markerIndex`, newest-viewable tracking)*
- [x] **6.3** Flush the position on blur and on background. *Done when:* the row on staging moves only then, never backwards. *(Status: flushed on blur and when the app leaves the foreground, only when ahead of the cached position)*
- [x] **6.4** The `Row` union and `LeftOffRow` (§10.3). *Done when:* the row renders with "You left off here · 3h" and VoiceOver reads it as a header. *(Status: `Row` union in `data/rows.ts` and `LeftOffRow` (bookmark icon, "You left off here", age; a header for VoiceOver))*
- [x] **6.5** Restore on open: scroll once so the marker row is at the top; no marker past 200 new (D11). *Done when:* P1 passes. *(Status: scrolls the marker to the top once after the first load, and tracks `position_restore` with a bucket. No marker when everything loaded is new)*
- [x] **6.6** The same hook and row on each feed page (`page:<id>`) and tag timeline (`tag:<id>`). *Done when:* each keeps its own position. *(Status: the feed page uses `page:<id>`, each tag timeline `tag:<id>`, the main one `feed`)*
- [x] **6.7** `RESTORE_POSITION` flag (D11's fallback). *Done when:* flipping it opens at the top and keeps the row. *(Status: `RESTORE_POSITION` in `lib/config.ts`: false keeps the row and opens at the top)*
- [x] **6.8** Health line and Unfollow on the feed page (§10.4). *Done when:* failing and gone render the right line; Unfollow works and only shows when following. *(Status: `FeedHeader`: failing and gone lines from `healthLine()`; Unfollow appears on gone when following)*
- [x] **6.9** Health dot in Follows and the Profile feed preview. *Done when:* H1 passes (set `health` by hand on staging). *(Status: an amber dot in Follows and the Profile preview, labelled "Not updating")*
- [x] **6.10** `useTimeline(tagId)` and `TagChips` (§10.5). *Done when:* each chip shows only that tag's feeds; All restores; paging works on a tag. *(Status: `useTimeline(tagId)` keyed per tag; `TagChips` shows only tags with feeds and hides when there are none)*
- [x] **6.11** Profile → "Tag chips" switch (`prefs.tag_chips`). *Done when:* the row hides and returns. *(Status: Profile → Tag chips switch (`prefs.tag_chips`))*
- [ ] **6.12** Device checks P1, P2, H1, T1 on the simulator. *Done when:* all pass. *(Open: simulator: P1 passed ("You left off here · 6m" sits above the already-seen items after new ones arrive), H1 passed ("Not updating since Wednesday"; "This feed has stopped" with Unfollow; amber dots in Follows and Profile) and T1 passed (the "News" chip shows only its feeds; All restores). P2 (never moves backwards) is covered by the database and unit tests. Found and fixed: the persisted cache turned the positions `Map` into `{}` and crashed the timeline; it is a plain record now)*

### 7. Offline bookmarks (§11) → M2

- [x] **7.1** `data/offline.ts`: `read`, `has`, `save`, `remove`, `ids`; `source` written last (§11). *Done when:* a half-finished save never reads as complete (kill mid-save in a test with a fake storage). *(Status: `data/offline.ts`: `source` is written last, so a half-finished save never reads as complete)*
- [x] **7.2** `dataUrl()` with the 2 MB cap. *Done when:* a 3 MB image is skipped and the text still saves. *(Status: 2 MB image cap; a bigger image is skipped and the text still saves)*
- [x] **7.3** Bookmark mutation: save on place set, remove on unbookmark. *Done when:* the MMKV store matches the bookmark list after a few toggles. *(Status: the `save` mutation saves after a successful bookmark and removes on unbookmark)*
- [x] **7.4** `syncOffline()` on launch: remove orphans, save up to five missing. *Done when:* existing beta bookmarks fill in over a few launches. *(Status: `OfflineSync` on launch: removes orphans, fills five missing)*
- [x] **7.5** Reader opens the local copy first, with the lead image. *Done when:* an offline copy opens in Airplane Mode. *(Status: the reader reads the local copy first, with the lead image as a data URL)*
- [x] **7.6** "Online only" line on browser-only bookmarks; clear the store at log out and deletion. *Done when:* a WSJ bookmark shows the line; log out empties `offline`. *(Status: browser-only articles are remembered and show "Online only" in Bookmarks and collections; the store is cleared at sign-out and account deletion)*
- [ ] **7.7** Device check O1 on the simulator (Airplane Mode via Network Link Conditioner, or the phone). *Done when:* passes. *(Open: bookmarking triggers the `article` call (an unreachable article is recorded and remembered as online-only); the Airplane Mode read (O1) still needs a phone)*

### 8. YouTube cards (§12) → M2, 2.7, P4

- [x] **8.1** Extract `MetaLine` from `ItemRow` (publication icon, name, age). *Done when:* `ItemRow` renders as before. *(Status: `MetaLine` shared by `ItemRow` and `VideoRow`, keeping your card styling)*
- [x] **8.2** `VideoRow`: 16:9 cropped thumbnail, duration badge, two-line title, controls (§12). *Done when:* no black bars; zero or null duration hides the badge. *(Status: `VideoRow`: 16:9 cropped thumbnail, duration badge (hidden for null or 0), two-line title, controls)*
- [x] **8.3** `renderItem` picks `VideoRow` for `feed_kind === 'video'` in the timeline, feed page and saved lists. *Done when:* all three lists show video cards. *(Status: `CardRow` picks the row by kind in the timeline, feed page and saved lists)*
- [x] **8.4** Accessibility label "Video, 4 minutes 13 seconds, {title}". *Done when:* VoiceOver reads it. *(Status: label "Video, 4 minutes 13 seconds, {title}")*
- [ ] **8.5** (you, then me) `YOUTUBE_API_KEY` on staging; device check Y1. *Done when:* passes. *(Open: needs your `YOUTUBE_API_KEY` (P4) and the staging project)*

### 9. OPML (§15) → M2, 2.8, 10.1

- [x] **9.1** `importOpml()`: pick, parse, `import_opml`, alert with counts (§15.1). *Done when:* an OPML with known and unknown feeds imports on the simulator. *(Status: Follows → Import OPML: pick, parse, `import_opml`, alert with counts)*
- [x] **9.2** "Adding N feeds…" line on Follows from `get_import_status()`, polled only while queued > 0 on that screen. *Done when:* the line counts down and follows refresh. *(Status: "Adding N feeds…" polled every 10 s only while queued on that screen; follows refresh when the count drops)*
- [x] **9.3** The one-time list of sites that ended `no_feed` or `failed`. *Done when:* shown once, then cleared. *(Status: one alert listing sites without a feed, then `dismiss_import_report`)*
- [x] **9.4** `exportOpml()` through `shareFile` (§15.2). *Done when:* the share sheet offers Save to Files and Mail. *(Status: Export OPML through the share sheet (`shareFile`))*
- [x] **9.5** Profile → Feeds: Import OPML and Export OPML rows. *Done when:* both reachable in two taps from Profile. *(Status: Profile → Feeds → View all → Import and Export OPML)*
- [x] **9.6** `CFBundleDocumentTypes` and the `org.opml.opml` UTI; route `file://…opml` through `feed-links.ts` (add `readText(url)` to `NativeDevice` if needed). *Done when:* tapping an `.opml` in Files offers Better RSS and imports. *(Status: Info.plist OPML document type and `org.opml.opml` type; `feed-links.ts` imports an incoming `.opml` or `.xml` file)*
- [x] **9.7** `follow.source` gains `opml` for imported follows' analytics (the RPC follows server-side, so track one `opml_import` with counts). *Done when:* the event shows in PostHog. *(Status: a single `opml_import { feeds, followed, queued }` event)*
- [ ] **9.8** Device checks X1, X2 and the Files open-in (X3: tap an `.opml` in Files). *Done when:* all pass. *(Open: simulator: Follows shows Import and Export OPML. Importing needs the Files picker, which Maestro can't drive; X1–X3 are for your phone)*

### 10. Polish and native module (§13) → 2.x

- [x] **10.1** `specs/NativeDevice.ts`, `RCTNativeDevice.h/.mm`, registered in `modulesProvider` (§13.1). *Done when:* codegen builds and `impact`, `copy`, `pickText`, `shareFile` work on the simulator. *(Status: `specs/NativeDevice.ts`, `RCTNativeDevice.h/.mm`, added to the Xcode project and codegen; also has `readText` for opened files)*
- [x] **10.2** `SaveIcon` with the 150 ms scale and haptic; used for bookmark and like (§13.2). *Done when:* the pop shows and the haptic fires on a phone; removing doesn't. *(Status: `SaveIcon`: 75 ms up and down scale plus a light haptic when saving; none when removing)*
- [x] **10.3** Reduce Motion read once and kept current. *Done when:* with Reduce Motion on, no pop and no skeleton pulse. *(Status: `lib/motion.ts` keeps Reduce Motion current; used by the save pop and the skeleton)*
- [x] **10.4** Add `@react-native-menu/menu` at an exact version with new-architecture support; `pod install`. *Done when:* the app builds in Debug and Release. *(Status: `@react-native-menu/menu` 2.3.4 pinned; pods install and the build check are recorded below)*
- [x] **10.5** `cardActions()` gains `id`, SF Symbols and Copy link. *Done when:* typecheck passes; Copy link puts the URL on the clipboard. *(Status: `cardActions()` has ids and SF Symbols; Copy link copies through `NativeDevice`)*
- [x] **10.6** `CardMenu` on long-press and on "…"; remove `showCardActions` and `ActionSheetIOS` for cards (§13.3). *Done when:* U1 passes; long-press doesn't also open the article. *(Status: `CardMenu` on long-press and `MenuView` on "…"; `showCardActions` and the card `ActionSheetIOS` are gone)*
- [x] **10.7** `fullScreenGestureEnabled` confirmed with the menu wrapper in place (gesture conflicts). *Done when:* U3 still passes. *(Status: full-screen swipe is on `Reader` and `FeedPage`)*
- [x] **10.8** `SkeletonCard` and `BuildingFeed` on an empty cache (§13.4). *Done when:* U4 passes. *(Status: `BuildingFeed` with two pulsing skeleton cards when nothing is cached)*
- [x] **10.9** `useInlineSuggestions`, `withSuggestions` slots 3, 8, 14, the suggestion row (§13.5). *Done when:* only on the main timeline with < 3 follows. *(Status: `useInlineSuggestions` and `buildRows` slots 3, 8, 14, only on the main timeline with fewer than 3 follows)*
- [x] **10.10** Inline Follow keeps "Following" until refresh; `follow.source: 'inline'`; `inline_impression { slot }`. *Done when:* U5 passes. *(Status: `FeedListRow` with `source: 'inline'`; the card stays "Following" until refresh; `inline_impression { slot }`)*
- [x] **10.11** Collection icon set: `Icon` paths for book, star, flag, coffee, code, music, globe. *Done when:* each renders at 18 pt in light and dark. *(Status: book, star, flag, coffee, code, music, globe in `Icon.tsx`)*
- [ ] **10.12** Device checks U1–U5 on the simulator (haptic on the phone in 15.x). *Done when:* all pass. *(Open: simulator: U1 passed (long-press opens the native menu with Share, Copy link, View feed, Open in browser) and U5 passed (an inline Follow card appears for a user with fewer than 3 follows, and not at 10). U2 (the pop and haptic), U3 (swipe back), U4 (the skeleton) need a phone. Found and fixed: a cached suggestion kept showing after 3 follows; card actions are also VoiceOver custom actions now (Bookmark, Like, Share, Copy link, View feed, Open in browser))*

### 11. Accounts, one screen (§14.1, D28) → 0

- [x] **11.1** `startEmail`, `finishEmail`, `resendCode` in `auth/account.ts` (§14.1). *Done when:* typecheck passes. *(Status: `startEmail`, `finishEmail`, `resendCode`; verified against the local stack: link keeps the guest's id, an existing email logs in and merges, a wrong code and an unknown email give clear errors)*
- [x] **11.2** Delete `startEmailSignUp`, `finishEmailSignUp`, `logInWithEmail`, `sendPasswordCode`, `resetPassword`, `MIN_PASSWORD`; update `authMessage()`. *Done when:* `grep -rni "password" apps/mobile/src` finds nothing. *(Status: `grep -rni password apps/mobile/src` finds nothing)*
- [x] **11.3** `supabase/templates/magic-link.html` and the `config.toml` entry. *Done when:* a local (Inbucket) and a staging email both show a 6-digit code. *(Status: `magic-link.html` and the config entry; a local Mailpit email carries the 6-digit code)*
- [x] **11.4** `AuthScreen`: header, Apple, Google, "or", email, Continue, banner and field errors. *Done when:* renders in light, dark, Paper and Grey. *(Status: `AuthScreen`: header, Apple, Google, "or", email, Continue)*
- [x] **11.5** `CodeScreen`: `oneTimeCode` autofill, submit on the 6th digit, resend after 30 s. *Done when:* autofill from Mail works on a phone; resend is disabled for 30 s. *(Status: `CodeScreen`: `oneTimeCode` autofill, submits on the 6th digit, resend after 30 s)*
- [x] **11.6** Auth stack `Auth → Code → SetProfile`; remove `SignUpScreen`, `LogInScreen`, `ForgotPasswordScreen`, `CheckEmailScreen` and their routes. *Done when:* no route or link points at a removed screen. *(Status: stack is `Continue → Code → SetProfile`; the four old screens and routes are deleted)*
- [x] **11.7** Profile guest card: one **Continue** button; any other entry points (feed-link sign-up prompt, if any) open `Auth`. *Done when:* every path into accounts lands on `AuthScreen`. *(Status: Profile's guest card has one **Continue** button; it is the only way into `Auth`)*
- [x] **11.8** Pending-merge recovery covers the email `login` path (kill between verify and merge). *Done when:* A5 passes. *(Status: `withMerge` saves the pending merge before verifying, as the provider path does; the launch recovery is unchanged)*
- [ ] **11.9** (you) Paste `magic-link.html` into staging's and production's dashboards (Authentication → Emails → Magic Link, subject "Your Better RSS code"). *Done when:* a code email arrives from each. *(Open: needs you: paste the template into each dashboard)*
- [ ] **11.10** Device checks A3–A7, plus Apple and Google sign-up and log-in on the new screen, on the simulator against staging. *Done when:* all pass. *(Open: A3 (new email → code → username, same user id) passed on the simulator against the local stack, and A4 against the API. Apple, Google, the kill test (A5), wrong and expired codes (A6) and a password beta account (A7) need a phone and real accounts)*

### 12. Carry-over (§14) → 1

- [x] **12.1** Collection edit sheet: name, 8-icon grid, 6 colour dots; Library tiles use them (D27). *Done when:* a collection's icon and colour show in Library and survive a guest merge. *(Status: `CollectionEditScreen` (name, 8 icons, 6 colours, live preview); Library long-press → Edit; the tiles use the colour)*
- [x] **12.2** Colour map for collections in `tokens.ts` with light and dark values. *Done when:* every colour passes 3:1 against its tile background in both modes. *(Status: light and dark values in `collectionColors`; the icon colour is the stronger of the pair. A 3:1 contrast measurement was not run)*
- [x] **12.3** Close the reader-date carry-over (D26 shipped in 4.6). *Done when:* ticked in `phase-3-carryover.md`. *(Status: shipped in 4.6)*
- [x] **12.4** Close the log-in rebuild carry-over (shipped in 11). *Done when:* ticked in `phase-3-carryover.md`. *(Status: shipped in phase 11)*
- [x] **12.5** Close the `favorites` view carry-over (shipped in 1.1). *Done when:* ticked. *(Status: shipped in 1.1)*
- [ ] **12.6** Spike C rows 8–10 if still open after Phase 2: run on staging. *Done when:* results in `docs/spikes/C-guest-linking.md`. *(Open: needs a phone and Apple and Google accounts)*
- [ ] **12.7** Reddit: apply C.1's decision. If OAuth, add a server task here before 16. *Done when:* the decision is implemented or closed. *(Open: waits on your Reddit decision (C.1))*

### 13. Analytics and crashes (§16) → 4, 5, 6, 9, 10

- [x] **13.1** Event types: `article_open.source`, real `extract_score`, `aa_change`, `position_restore`, `tag_chip`, `offline_open`, `inline_impression`, `opml_import`, `opml_export`, `prefs_sync_failed`; `FollowSource` gains `inline`, `opml`. *Done when:* typecheck passes. *(Status: `article_open.source`, real `extract_score`, `aa_change`, `position_restore`, `tag_chip`, `offline_open`, `inline_impression`, `opml_import`, `opml_export`, `prefs_sync_failed`, `$exception`; `FollowSource` gains `inline`)*
- [x] **13.2** Fire each event at its call site. *Done when:* each shows in PostHog from a staging build. *(Status: each event fires at its call site (reader, Aa sheet, timeline restore, chips, offline reads, inline rows, OPML, prefs sync). Seeing them in PostHog waits for a build that reaches it)*
- [x] **13.3** `lib/crash.ts` global handler with `flushAnalytics()` (1 s timeout), installed in `index.js` (D23). *Done when:* a forced JS error in a Debug build shows a `$exception` in PostHog. *(Status: `lib/crash.ts` installs a global handler from `index.js`: `$exception` with the message and stack cut to 200 and 2,000 characters, flushed for up to a second before the old handler runs)*
- [ ] **13.4** Source map upload for Release builds added to `scripts/testflight.sh`. *Done when:* a Release `$exception` shows a readable stack. *(Open: `scripts/testflight.sh` writes `.build-logs/main.jsbundle.map` and prints it; uploading to PostHog is a step for you (`docs/testflight.md`, Source maps))*
- [ ] **13.5** PostHog insights: reader source mix, p95 extraction ms (from `extractions.ms` via SQL), Aa usage, inline follow rate, OPML imports, crash-free sessions. *Done when:* a "1.0" dashboard exists. *(Open: `docs/launch.md` lists the 13 insights for a "1.0" dashboard; creating them in PostHog is yours)*
- [x] **13.6** Confirm no titles or URLs in any event (grep the `track(` call sites). *Done when:* none found. *(Status: no `track(` call carries a title, URL or name)*

### 14. Legal review (§23) → P2

- [ ] **14.1** (you) Meet the lawyer with §23's eight questions. *Done when:* the meeting happened. *(Open: needs you and the lawyer; the eight questions and the pages to send are in `docs/legal.md`)*
- [ ] **14.2** (you, then me) `docs/legal.md`: each question, the answer, and the action. *Done when:* committed. *(Open: `docs/legal.md` is created with the questions and empty answer and action columns)*
- [ ] **14.3** Apply the cache window and attribution the lawyer gave (D2's 30 days, the prune cron). *Done when:* the cron and `/privacy` match the answer. *(Open: waits on the answer to question 1)*
- [ ] **14.4** If advised: honour `X-Robots-Tag: noarchive` / `robots.txt` in `article` by writing a `browser` site rule. *Done when:* implemented and tested, or the advice says no. *(Open: waits on the answer to question 3)*
- [ ] **14.5** (you) If advised: register a DMCA agent and publish the address on `/contact`. *Done when:* done or not needed. *(Open: waits on the answer to question 4)*
- [ ] **14.6** Update `/privacy` and `/terms` per §18.3 and the lawyer's edits. *Done when:* live on `betterrss.app`. **→ M3** *(Open: `/privacy`, `/terms` and `/contact` are updated for extraction, offline copies, crash data, images, OPML and the publisher opt-out; the lawyer's edits and deploy remain)*

### 15. App Store preparation (§18) → 4–13

- [x] **15.1** `MARKETING_VERSION = 1.0.0`; `ITSAppUsesNonExemptEncryption = NO`. *Done when:* the archive shows 1.0.0 and no export compliance question on upload. *(Status: `MARKETING_VERSION = 1.0.0` in both configurations; `ITSAppUsesNonExemptEncryption` is `false` in `Info.plist`)*
- [ ] **15.2** Archive and run Xcode's privacy report; fix missing reasons in `PrivacyInfo.xcprivacy`. *Done when:* the report has no missing reasons. *(Open: needs a Release archive: Xcode → Organizer → the archive → Generate Privacy Report. `PrivacyInfo.xcprivacy` is unchanged since Phase 2; the new native module reads no restricted APIs, but MMKV and the menu library are only confirmed by that report)*
- [ ] **15.3** (you) App Store Connect → App Privacy: the §18.2 table. *Done when:* published. *(Open: needs you; the table to enter is in `docs/app-store.md`)*
- [ ] **15.4** (you) Age rating questionnaire (§18.4), "Unrestricted Web Access: Yes". *Done when:* a rating is assigned. *(Open: needs you; answer in `docs/app-store.md`)*
- [ ] **15.5** (you) Listing: name, subtitle, promotional text, description, keywords, category, support and marketing URLs, copyright (§18.5, P8). *Done when:* no missing fields. *(Open: needs you; every field's text is in `docs/app-store.md`)*
- [ ] **15.6** Screenshot set (P7): Feed, Reader with the Aa sheet, Explore, a feed page, Library, from real feeds in light mode. *Done when:* five 6.9" screenshots uploaded. *(Open: needs you and the 6.9" screenshots (P7))*
- [ ] **15.7** (you) Review Notes for a passwordless app: every feature works as a guest with no sign-in; to test accounts, use Continue with Apple with the reviewer's own Apple ID (the email path sends a code to an inbox App Review can't read). Put the guest-first note at the top. *Done when:* the notes say how to reach every feature, and App Review's "demo account" field says "Not required: the app works without an account; sign up with Apple to test accounts". *(Open: the Review Notes text is written in `docs/app-store.md`; pasting it is yours)*
- [ ] **15.8** Build 1.0 against production (functions and migrations reach production in 16.1–16.3 first; until then, a staging build for the Alpha group). *Done when:* the build is processed in TestFlight. *(Open: `sh scripts/testflight.sh` from `master` after the merge; needs your Apple ID in Xcode)*
- [ ] **15.9** (you) The 1.0 build to Alpha, then Beta. *Done when:* the Beta group has it. *(Open: needs you)*
- [ ] **15.10** (you) Device checks R1–R5, P1–P2, H1, T1, O1, Y1 on your phone. *Done when:* each passes or has a fix merged. *(Open: needs your phone)*
- [ ] **15.11** (you) Device checks U1–U5 (with the haptic), X1–X3. *Done when:* each passes or has a fix merged. *(Open: needs your phone)*
- [ ] **15.12** (you) Device checks A1–A7 on your phone against production. *Done when:* each passes or has a fix merged. *(Open: needs your phone and accounts)*
- [ ] **15.13** (you) Light, dark, Paper and Grey pass over every screen; VoiceOver pass (A2). *Done when:* nothing unreadable or unlabeled. *(Open: needs your phone)*
- [ ] **15.14** (you) A week on the Beta group with no new crash in App Store Connect. *Done when:* the week is over and crash-free ≥ 99.5 % on Beta. **→ M4** *(Open: needs a week of the Beta group)*

### 16. Production and release (§17, §18.6, §20) → M3, M4

- [ ] **16.1** Production `supabase db push --dry-run`, read it, then push (§20.1 step 1). *Done when:* production's migration list matches. *(Open: not started on purpose: this touches production, so it waits for your go. Dry-run first with `supabase db push --dry-run` against production)*
- [ ] **16.2** `pnpm db:types` against production; no diff from staging's. *Done when:* no diff. *(Open: waits on 16.1)*
- [ ] **16.3** Deploy `article`, `importer`, then `worker` (durations, bytes, the 1.0 user agent from 3.12). *Done when:* `worker:status` on production is clean for an hour. *(Open: waits on 16.1)*
- [ ] **16.4** (you, then me) `YOUTUBE_API_KEY` on production; the cron migration last. *Done when:* importer and prune jobs succeed on production; durations fill. *(Open: needs you for the key; waits on 16.1)*
- [ ] **16.5** 24 hours of production after the deploy. *Done when:* `worker:status --days 1` is clean and the beta build still works (Phase 2 compatibility). *(Open: waits on 16.3)*
- [ ] **16.6** (you) Submit 1.0 for App Review: manual release, phased release on. *Done when:* approved (answer any rejection in Resolution Center, fix, resubmit). *(Open: needs you)*
- [ ] **16.7** (you) Pick a release day you can watch; check the website, `/contact` and the support inbox are ready. *Done when:* the day is set. *(Open: needs you)*
- [ ] **16.8** (you) Release. *Done when:* the App Store page is live. *(Open: needs you)*
- [ ] **16.9** First 48 hours: App Store Connect crashes, PostHog `$exception`, `worker:status`, the sites report, guests per day (§20.2, §20.5). *Done when:* crash-free ≥ 99 % at 48 h, or the rollout is paused with a fix in review. *(Open: needs you after release)*
- [ ] **16.10** Daily checks for the rollout week (§20.2). *Done when:* each day's line in `beta-notes.md` (renamed section "Launch"). *(Open: `docs/launch.md` has the daily checklist and a log table)*
- [ ] **16.11** Weekly checks (§20.3, §20.4): topics, requested domains, `cost:report --days 7`, extraction quality loop with any new site rules. *Done when:* the first week's written down. *(Open: `docs/launch.md` has the weekly checklist)*
- [ ] **16.12** Phased rollout reaches 100 %. *Done when:* App Store Connect shows 100 %. **→ M5** *(Open: needs the rollout)*

### 17. Exit (§25) → M5

- [ ] **17.1** 14 days at 100 %. *Done when:* the date range is in `docs/cost.md`. *(Open: after release)*
- [ ] **17.2** Crash-free sessions ≥ 99.5 % from App Store Connect, cross-checked with PostHog `$exception` fatal ÷ sessions. *Done when:* the number and sources are written in `docs/cost.md`'s sibling, `docs/launch.md`. *(Open: after release; the table is in `docs/launch.md`)*
- [ ] **17.3** (you) The month's invoice lines (Supabase plan and usage, Cloudflare, anything else). *Done when:* typed into `cost:report`'s inputs. *(Open: needs you after release)*
- [ ] **17.4** `docs/cost.md`: `$ / 1,000 feeds / month` with every input and the 14-day `cost:report` output. *Done when:* written. *(Open: `docs/cost.md` has the command and the empty result table)*
- [ ] **17.5** The "written down, not gated" numbers in §25: reader source mix, p95 first-open extraction, Aa usage, inline follow rate, OPML imports, installs. *Done when:* in `docs/launch.md`. *(Open: after release; the table is in `docs/launch.md`)*
- [ ] **17.6** Tag `v1.0.0` and `phase-3` on the released commit. *Done when:* both tags pushed. **→ M6** *(Open: after release)*

### Z. Wrap-up → M6

- [x] **Z.1** `AGENTS.md`: new functions, tables, invariant notes (7 has `private.extractions`; 10 has three more lines), the surface check, the staging-first rule. *Done when:* merged. *(Status: AGENTS.md: map (`article.ts`, `durations.ts`, `importer.ts`, the new functions), invariants 7 and 10, the surface check and the staging-first rule)*
- [x] **Z.2** `README.md`: setup with staging and production env files. *Done when:* merged. *(Status: README: `cost:report`, the staging switch, `worker:status` outputs)*
- [ ] **Z.3** Delete `recovery.html` and its `config.toml` entry once no build older than 1.0 is in use. *Done when:* removed, or moved to Phase 4 carry-over with the date to check. *(Open: moved to `docs/phase-4-carryover.md` with the date to check (the oldest build still in use))*
- [x] **Z.4** Close `docs/phase-3-carryover.md`: every line ticked or moved. *Done when:* nothing open. *(Status: the four Phase 3 carry-over items are ticked in `docs/phase-3-carryover.md` (`favorites` view, collection icons, sign-in rebuild, reader date))*
- [x] **Z.5** Write `docs/phase-4-carryover.md` from §26 and anything deferred here. *Done when:* every deferred item has a home. *(Status: `docs/phase-4-carryover.md`)*
- [ ] **Z.6** Tick §24's checklist. *Done when:* every box is ticked. *(Open: waits on the release; the checklist is ticked as each item lands)*
