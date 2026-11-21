# Carry-over to Phase 1

From the Phase 0 build. Items marked "blocked" were not finished because they need an account, a device or Docker.

## Product and pipeline

- YouTube `@handle` rule: the page carries `"externalId":"UC..."`; build `youtube.com/feeds/videos.xml?channel_id=...`. Generic discovery cannot find it (verified live).
- Reddit `.rss` returned 404 and 429 from this machine. Decide on authenticated or proxied access before relying on it.
- Substack `/feed` and the other platform rules go in `server/discover.ts` as extra candidate generators; nothing else changes.
- 301 handling (F4): `canonicalUrl` and `feed_aliases` exist. Still to do: when the new URL already belongs to another feed, merge the two (re-point follows, dedupe items), and consider requiring the redirect to hold for several fetches before rewriting.
- Health states (F3): `last_status`, `last_success_at` and `fetchMs` are already recorded. Define precedence `gone > failing > slow > ok` from the feed's own outcomes.
- Scheduling columns (`interval`, `next_fetch_at`, `consecutive_errors`) and the pg_cron job that fills the `fetch_feeds` queue.
- Admin override columns plus a `feeds_public` view (`coalesce(override, fetched)`). Title overrides matter now: `NYT > Top Stories` cleans to `NYT`, not "New York Times".
- Item retention (F7) and cross-feed duplicates (F8) are undecided.
- Section text is sometimes a tagline (`Al Jazeera` plus `Breaking News, World News and Video from Al Jazeera`). Decide whether the feed page shows it.
- DNS pinning against rebinding and a 10 s connect timeout apply if the worker runs on Node. Deno has neither hook.

## Security

- Per-user and per-IP rate limiting on discovery and on pull-to-refresh priority (F11, F15).
- WebView reader hardening: no JavaScript, intercept navigation, block `file://` (F14).
- Whether guests count toward follower numbers, Popular and the Explore gate (F13).

## Auth

- Spike C matrix (`docs/spikes/C-guest-linking.md`): run rows 1 to 10 on a device against a hosted project.
- Anonymous sign-in rate limit and CAPTCHA.
- `merge_guest` currently moves follows only. Each new library table adds a line there and a test.

## Infrastructure (blocked on Docker or accounts)

- Run `supabase db reset`, `pnpm db:types` (replace the hand-written `database.types.ts`) and `pnpm db:test` equivalents once Docker is available. The CI `database` job does the first two.
- Spike A on the hosted project: bundle by import map, real CPU and memory, Reddit and YouTube egress, the three feeds over 10 MB.
- Spike B on Edge: one page per invocation.
- Confirm `scripts/env.sh` writes `.env` with the installed CLI.
- Real V1 feed export to replace the stand-in `packages/core/fixtures/feeds.txt`.
