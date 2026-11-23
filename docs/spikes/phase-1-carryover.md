# Carry-over to Phase 1

From the Phase 0 build. Items marked "blocked" were not finished because they need an account, a device or Docker.

## Product and pipeline

- [x] YouTube `@handle` rule: the page carries `"externalId":"UC..."`; build `youtube.com/feeds/videos.xml?channel_id=...`. Generic discovery cannot find it (verified live). *(done in Phase 1 (`platforms.ts`))*
- [x] Reddit `.rss` returned 404 and 429 from this machine. Decide on authenticated or proxied access before relying on it. *(decided in Phase 1 (D16: keep the rule, expect failure))*
- [x] Substack `/feed` and the other platform rules go in `server/discover.ts` as extra candidate generators; nothing else changes. *(done in Phase 1 (`platforms.ts`))*
- [x] 301 handling (F4): `canonicalUrl` and `feed_aliases` exist. Still to do: when the new URL already belongs to another feed, merge the two (re-point follows, dedupe items), and consider requiring the redirect to hold for several fetches before rewriting. *(done in Phase 1 (`move_feed_url`, three sightings))*
- [x] Health states (F3): `last_status`, `last_success_at` and `fetchMs` are already recorded. Define precedence `gone > failing > slow > ok` from the feed's own outcomes. *(done in Phase 1 (`nextUpdate`))*
- [x] Scheduling columns (`interval`, `next_fetch_at`, `consecutive_errors`) and the pg_cron job that fills the `fetch_feeds` queue. *(done in Phase 1)*
- [x] Admin override columns plus a `feeds_public` view (`coalesce(override, fetched)`). Title overrides matter now: `NYT > Top Stories` cleans to `NYT`, not "New York Times". *(done in Phase 1)*
- Item retention (F7) and cross-feed duplicates (F8) are undecided.
- Section text is sometimes a tagline (`Al Jazeera` plus `Breaking News, World News and Video from Al Jazeera`). Decide whether the feed page shows it.
- DNS pinning against rebinding and a 10 s connect timeout apply if the worker runs on Node. Deno has neither hook.

## Security

- [x] Per-user and per-IP rate limiting on discovery and on pull-to-refresh priority (F11, F15). *(done for discovery; pull-to-refresh floors done)*
- [x] WebView reader hardening: no JavaScript, intercept navigation, block `file://` (F14). *(done in Phase 1)*
- Whether guests count toward follower numbers, Popular and the Explore gate (F13).

## Auth

- [x] Spike C matrix (`docs/spikes/C-guest-linking.md`): run rows 1 to 10 on a device against a hosted project. *(rows 1 to 5 and 7 done; the rest moved to phase-2-carryover.md)*
- Anonymous sign-in rate limit and CAPTCHA.
- `merge_guest` currently moves follows only. Each new library table adds a line there and a test.

## Infrastructure (blocked on Docker or accounts)

- [x] Run `supabase db reset`, `pnpm db:types` (replace the hand-written `database.types.ts`) and `pnpm db:test` equivalents once Docker is available. The CI `database` job does the first two. *(done)*
- [x] Spike A on the hosted project: bundle by import map, real CPU and memory, Reddit and YouTube egress, the three feeds over 10 MB. *(done)*
- [x] Spike B on Edge: one page per invocation. *(done)*
- [x] Confirm `scripts/env.sh` writes `.env` with the installed CLI. *(done)*
