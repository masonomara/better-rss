# Better RSS Goal

## Project Context (core)

**The bar**: as polished as Linear's website or Apple Notes. That means a simple purpose, simple design, simple architecture and simple implementation. Every decision should make things better for the user (UX), the developer (DX) and coding agents (AX) together, without breaking anything. When a choice helps one and costs another, pick something simpler.

Better RSS is a mobile RSS reader with a shared feed catalog and a discovery tab. The app is React Native and the bundle is `BetterRSS` at version 1.0.0 (code). It ships on iOS (the app uses `ActionSheetIOS`, `Alert.prompt` and native Safari and Device modules, and the README says "iOS first"). iOS comes first. Android and a web app are the same lower priority, and nobody works on them until iOS is up and running. Supabase is the backend (code).

People use it to:

- follow sites by URL, by search, or from Explore (code)
- read new items in one reverse-chronological timeline that remembers where they left off (code)
- read articles in a clean reader view (code)
- save items as likes, bookmarks or named collections, and read bookmarks offline (code)

The app starts without sign-up. Each install gets an anonymous guest account on launch (code). Signing up later keeps everything the guest saved (code).

Feeds are shared across all users. One `feeds` row per URL serves every follower. A server worker fetches each feed on an adaptive schedule, so users never fetch feeds themselves (code).

How data moves (code):

1. **Add a feed.** The user types or pastes a URL in Explore, opens a `feed://` link, or opens an `.opml` file. The `add-feed` Edge Function checks a rate limit, normalizes the URL, and returns the feed if it's already known. Otherwise it fetches the URL through an SSRF-safe fetcher (public IPs only, 10 MB cap, 5 redirects, 20 s timeout), finds the feed in the page, then parses and normalizes it. `ingest_feed` saves the feed, its items and any URL aliases. The app shows a preview card. Following is a direct insert into `follows`.
2. **Refresh.** pg_cron calls the `worker` function every minute. `claim_due_feeds` leases up to 40 due feeds that are followed or marked starter. Feeds are fetched with ETag and Last-Modified, a few hosts at a time, within a 100 s budget. A host that answers 429 or 503 is paused. New items are saved and `record_fetch` sets the next fetch time and the feed's health. The same run fills in YouTube durations when `YOUTUBE_API_KEY` is set. A pull-to-refresh calls `request_refresh`, which moves the user's feeds to due, at most once every 5 minutes.
3. **Timeline.** `get_timeline` pages through items from the user's follows, optionally filtered by one of their tags, using a `(sort_at, id)` cursor with 50 items per page. A user with no follows sees the feeds marked `starter`. The top item the user has seen is saved to `reading_state` per timeline, and a "left off" marker shows on the next visit.
4. **Read.** Tapping an article opens the Reader. The `article` function chooses a source: the feed's own HTML if it has at least 150 words, otherwise a Defuddle extraction of the page cached in `private.extractions`, otherwise the browser. A per-host `site_rules` entry can force `feed` or `browser`. Video, podcast and social items open in the in-app browser.
5. **Topics.** Every 10 minutes the `tagger` function sends untagged feeds to a Cloudflare Worker. The Worker runs Llama Guard for safety and Llama 3.1 8B for up to 3 topics. Explore shows only feeds rated `ok` that have at least 2 followers, unless an operator overrides that.
6. **OPML import.** `import_opml` follows the feeds already in the catalog right away and queues the rest. The `importer` function, run every minute, discovers queued feeds and follows them. The Follows screen polls for progress and lists sites where no feed was found.

## Non-Goals (core)

- No social features and no public identity. Users don't get public usernames (see Planned Changes: public usernames are cut, leaving only an optional private preferred name and profile photo in Settings).
- No user-run feed fetching on the device. All fetching happens on the server (code).
- No in-app admin UI. Operator work is CLI scripts and SQL files in `supabase/admin/` (code).
- No push notifications (inferred: there's no notification library or code).
- No paid tier, payments or per-user plans in 1.0. The app is free. The existing rate limits and `pnpm cost:report` keep costs in check.
- No Android or web app until iOS is up and running.
- No in-app view for `social` items. They keep opening in the in-app browser.

## User Roles (core)

- **Guest**: created automatically with `signInAnonymously` the first time the app launches without a session (code). A guest can follow, tag, like, bookmark, create collections, change reading preferences and import or export OPML; all of these are RLS-scoped to `auth.uid()` (code). A guest doesn't see Log out or Delete account (code). Guests older than 365 days with no follows, bookmarks, likes or recent session are pruned every week (code).
- **Account**: a guest becomes an account by signing up with Apple, Google or an emailed 6-digit code (code). If the identity is new, it's linked to the guest user, so the data stays in place (code). If the identity already belongs to an account, the app mints a 15-minute merge token, signs in, and calls `merge_guest`, which copies the guest's follows, tags, collections, bookmarks, likes, reading positions, preferences and import queue into the account (code). An account can log out and delete itself; deletion also revokes the stored Apple refresh token (code).
- **Operator**: not a user role in the app. This is whoever holds the service-role key and runs `pnpm catalog:seed`, `topics:tag`, `worker:status`, `cost:report` and the SQL in `supabase/admin/` to set title overrides, site rules, topic status and Explore overrides (code for the tools). The operator is always one person. There will be no other admins and no in-app admin.

Account fields: email or provider identity from Supabase Auth, plus an optional private preferred name ("what Better RSS calls you") and profile photo editable in Settings. Today the code also has public `username`, `nickname`, a post-signup `SetProfile` screen, and a Google-photo/initials avatar; public usernames and `SetProfile` go, while private preferred name and profile photo move to Settings (see Planned Changes).

## User Flows (core)

**First launch as a guest**
1. The app opens on the Feed tab, and a guest session is created in the background (code).
2. With no follows, the timeline shows items from `starter` feeds (code). While it loads, the screen shows "Building your feed" (code).
3. While the user follows fewer than 3 feeds, suggestion rows appear at positions 3, 8 and 14 of the timeline (code).
Failure: no items, so the screen shows "Nothing new yet. Pull to refresh, or follow another site in Explore." (code)

**Add a feed by URL**
1. In Explore, the user types or pastes into "Search or paste a link" (code).
2. If the text looks like a URL, `add-feed` runs after an 800 ms pause or when the user presses Go. Plain text runs `search_feeds` and `search_topics` after 250 ms, once it's at least 2 characters (code).
3. A preview card appears with a Follow button. Tapping Follow inserts a row into `follows` right away, and the timeline, Explore and tag caches refresh (code).
Failure: "That isn't a link." / "Try again in a few minutes." (rate limited: 30 per user or 120 per IP per hour) / "Couldn't reach {domain}." / "{domain} doesn't publish a feed." In the no-feed case the domain is logged to `requested_domains` (code).

**Read the timeline**
1. Feed tab: items from followed feeds, newest first. Tag chips at the top filter by a user tag (code).
2. Scrolling records the newest item seen. When the user leaves the screen or backgrounds the app, the position is saved if it's ahead of the stored one (code).
3. On return, the list scrolls to the "left off" marker (code).
4. Pull to refresh asks the server to fetch the user's feeds now and reloads the timeline (code).

**Read an article**
1. Tap an article card to open the Reader. If the feed text is long enough it shows at once; otherwise a spinner shows while `article` runs (code).
2. The Reader renders sanitized HTML in a WebView with JavaScript off, styled by the user's appearance settings. Links open in the in-app browser (code).
3. The header has the Aa (appearance) and Share buttons (code).
Failure: no readable source, or extraction rate-limited (120 per user or 600 per IP per hour), so the Reader closes and the page opens in the in-app browser (code).

**Save an item**
1. Long-press a card for the menu (Share, Copy link, View feed, Open in browser), or use the save control to open the Save To sheet (code).
2. Save To: toggle Liked; pick Bookmarks or a collection; or "New collection…" (code).
3. The change shows at once (optimistic), retries 3 times, and rolls back on failure (code). A new bookmark is saved for offline reading, with its image if under 2 MB (code).
Failure: the article can only be read in the browser, so the item is marked "Online only" in the saved list (code).

**Organize follows**
1. Profile → Feeds → View all opens Follows, grouped by tag. Feeds that need attention show a warning dot (code).
2. Row "…" menu: View feed, Tags…, Unfollow (code).
3. Tags… opens a sheet of the user's tags with a "New tag…" option (code).

**Import and export OPML**
1. Follows → Import OPML picks a file. Opening an `.opml` file into the app does the same (code).
2. The alert reads "Following N", plus "Adding M more in the background." when feeds were queued (code).
3. Progress shows "Adding N feeds…" and is polled every 10 s (code).
4. When the queue finishes, sites with no feed are listed once in an alert (code).
5. Export OPML shares `Better RSS.opml` with tags as groups (code).
Failure: "No feeds in that file." or "Could not import" (code). The import limit is 1,000 feeds (code).

**Sign up / log in**
1. Profile → Continue → "Keep your feeds" (code).
2. Apple, Google, or email + Continue → "Check your email" → 6-digit code; resend is allowed after 30 s (code).
3. A new account closes the modal, with the guest's data already in place. An existing account merges the guest's data and closes the modal (code).
Failure: wrong or expired code, or too many emails, each with its own message (code).

**Delete account**
1. Profile → Delete account → confirm "Your feeds, bookmarks and likes are deleted. This can't be undone." (code)
2. The `delete-account` function revokes Apple, deletes the auth user (cascading to user rows), and the app signs out into a fresh guest (code).

## Screens (core)

Navigation is three bottom tabs plus a root stack (code). There are no web routes in the app; the website is separate.

- **Feed (tab)**: timeline of item cards (article rows or video rows with duration), the left-off marker, and inline suggestions. Top bar: Profile button, title, Aa button. Optional tag chips (code).
- **Explore (tab)**: search/URL field. When empty: Categories chips, Popular row, Random row, each with "See all". When typing: a discovered-feed preview, matching feeds, matching topics, and a "What is RSS?" row (code).
- **Library (tab)**: Liked, Bookmarks, the user's collections with icon and colour, and "New collection". Long-press a collection to Edit or Delete; deleting moves its items to Bookmarks (code).
- **Reader** `{ itemId }`: article WebView, Aa and Share (code).
- **FeedPage** `{ feedId }`: feed header (title, section, description, site link, health line, Unfollow) and the feed's items with their own left-off marker. Follow moves into the header after scrolling past the hero (code).
- **Topics**: every visible topic, A–Z (code). **Topic** `{ topicId }`: feeds in that topic, paged 30 at a time (code).
- **FeedList** `{ list: popular | random }`: Popular is paged 30 at a time; Random returns 50, reshuffled daily per user (code).
- **Saved** `{ place }`: cards in Liked, Bookmarks (no collection), or one collection (code).
- **SaveTo** (sheet) `{ itemId }`: Liked, Bookmarks, collections, New collection (code).
- **FeedTags** (sheet) `{ feedId }`: the user's tags as checkboxes, plus New tag (code).
- **CollectionEdit** (sheet) `{ id }`: name (1–60 characters, unique per user, case-insensitive), 8 icons, 6 colours (code).
- **Appearance** (sheet): text size 14–24; theme (original, quiet, paper, bold, calm, focus); appearance (light, dark, system); 8 fonts; Bold Text; and under "Accessibility & Layout Options", line, character and word spacing, margins (steps 0–4) and Justify Text (code).
- **Profile**: the account's profile photo, preferred name, and email, with Settings to edit preferred name and photo (planned; today shows Avatar, nickname, and `@username` in code), or the guest "Keep your feeds" card; first 6 follows plus "View all"; Tag chips switch; What is RSS? / Privacy / Terms (open betterrss.app); Log out and Delete account for accounts (code).
- **Follows**: Import/Export OPML, import progress, follows grouped by tag (code).
- **Auth modal**: Continue (Apple, Google, email) → Code (6 digits) (code).
- **Podcast view** (planned for 1.0, see Planned Changes): a podcast's episodes with durations and play controls, played in the in-app background audio player.
- **Video player** (planned for 1.0, see Planned Changes): foreground in-app YouTube player opened on tap, paused on blur and app background.

Field constraints (code):
- Tag name: 1–40 characters trimmed, unique per user, case-insensitive
- Collection name: 1–60 characters trimmed, unique per user, case-insensitive

**Website** (`apps/web`, Next.js): landing page, `/rss` (what RSS is), `/privacy`, `/terms`, `/contact` (bot contact page, which the fetcher's User-Agent links to), `/delete` (how to delete your account) (code).

## Key Mutations (core)

User writes (code):
- Follow / unfollow: upsert or delete on `follows`. Unfollowing cascades to that feed's `feed_tags`.
- Like / unlike: `likes`.
- Bookmark / move / unbookmark: `bookmarks.collection_id`. A bookmark to a new collection first calls `ensure_collection`.
- Create / rename / restyle / delete a collection: `ensure_collection`, plus updates and deletes on `collections`. Deleting sets that collection's bookmarks to no collection.
- Tag / untag a feed: `ensure_tag` + `feed_tags`.
- Save reading position: `set_reading_position` (only moves forward).
- Preferences: upsert on `preferences`, 1 s after the last change.
- Request refresh: `request_refresh`.
- **Import OPML: `import_opml` writes `follows`, `tags`, `feed_tags` and `private.import_queue` in one function call (atomic).**
- **Merge guest: `merge_guest` copies 8 tables in one function call and burns the token (atomic).**
- **Delete account: Apple revoke, then `auth.admin.deleteUser`, which cascades to every user-owned table.**

Server writes (code):
- **`ingest_feed`: upserts the feed, items and aliases together.**
- `record_fetch`: schedule, health, errors, redirects. `move_feed_url` runs after 3 redirect hits to the same place.
- **`record_tagging`: safety review, new topics and `feed_topics` together.**
- `record_extraction`, `record_durations`, `finish_import`, `log_worker_run`, `note_requested_domain`.

## Success State (core)

- [ ] On a fresh install, the Feed tab shows starter items with no sign-up, and a new anonymous user appears in `auth.users`.
- [ ] Pasting `https://www.theverge.com` in Explore shows a preview card. Tapping Follow adds a row to `follows`, and the feed's items appear in the Feed tab after a pull to refresh.
- [ ] Opening a short-summary article shows extracted text in the Reader, and a row appears in `private.extractions`. Reopening it doesn't fetch again.
- [ ] Bookmarking an item into a new collection shows it under that collection in Library. With the device offline, the item still opens in the Reader.
- [ ] Signing in as a guest with follows to an existing account merges the follows into that account, and `private.merge_tokens` holds no token for the guest.

## First Release (core)

Every flow above is in the code, and the marketing version is 1.0.0 (code). Only TestFlight demo builds have gone out. Nothing is on the App Store yet. 1.0 is the first App Store release, on iOS only.

### Planned Changes

- **Simplify profiles to private preferred name & photo (cut public usernames).** Remove public `@username`s, `username_available`, the reserved-name list, the `SetProfile` screen, and the check that sends new accounts to it. Accounts (`auth.users` + `merge_guest`) continue handling cross-device and reinstall sync for subscriptions and library data; replace the username flow with optional private Settings for a profile photo and preferred name ("what Better RSS calls you"), paired with the account's email in the Profile header. Keep account deletion cascading cleanly and update `merge_guest` / `scripts/merge-accounts.sql` to match.
- **Cut unused topic states.** Drop `crowd` from `topic_source` and `merged` from `topic_status`, plus `topics.merged_into` and the `coalesce(t.merged_into, t.id)` in the topic views. Remove the commented-out merge recipe in `supabase/admin/topics.sql`. Keep `rejected`, because hiding a bad topic is a real operator action and `feed_topic_weights` already filters it out. This is only about topics: `feeds.merged_into` handles feed redirects and stays.
- **Remove the app's staging switch.** Delete the empty `staging` block in `apps/mobile/src/lib/config.ts`. The app talks to production, and development uses local Supabase. `.env.staging` for the server scripts isn't affected.
- **Fix in-app Reader loading failures (1.0).** Diagnose and fix sites that fail to load properly in the in-app Reader view (notably Marginal Revolution and Y Combinator) before public release.
- **In-app podcast and video players (1.0).** Ship both before the first public release:
  - **Podcast player & podcast view**: Persist enclosure media URLs/MIME types and `itunes:duration`, sync per-user episode playback positions across devices (merged on guest sign-up and deleted with the account), play audio in the background with lock-screen controls, and list episodes with play controls inside the podcast's feed screen.
  - **Foreground video player & YouTube Shorts filter**: Exclude YouTube Shorts from timelines by default (with a preference to show them) and play YouTube items on tap in a foreground in-app player that pauses on blur and app background.
- **UX audit & Figma design system overhaul (1.0).** Before public release, run a design system and screen-by-screen UX audit, recreate the system and screens in Figma, and implement the mockups incrementally while preserving the Apple Books-style Appearance settings (themes, light/dark/system, font size, font family, bold text, spacing, margins, and justification).
- **Fold the classifier into the tagger.** The `tagger` Edge Function calls Workers AI directly over its REST API: `POST https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}` with a bearer token. That token needs `Workers AI - Read` and `Workers AI - Edit`. The request body is the same as today's `env.AI.run` call (`messages`, `max_tokens`, `temperature`, and `response_format` with `json_schema`), and the answer comes wrapped in `{ result, success, errors }`. With this change `workers/classify` goes, along with its Wrangler deploy, its `CLASSIFY_KEY` and the `x-classify-key` header. The tagger gets two secrets in its place: the account ID and the API token. Both models stay: `@cf/meta/llama-guard-3-8b` and `@cf/meta/llama-3.1-8b-instruct-fp8-fast`. In Cloudflare's May 2026 deprecations the plain `llama-3.1-8b-instruct` and `-fp8` variants were retired, but `-fast` variants stay active. Check the model page again before building (Cloudflare docs, checked 2026-12-20).

## Stack and Conventions (core)

- **Monorepo**: pnpm workspaces, Node ≥ 24, TypeScript 5.9 (code).
- **`packages/core`**: pure functions (parsing, normalization, dedupe, dates, OPML, scheduling, reader source choice, topic rules). A script enforces no I/O (code).
- **`packages/server`**: fetch, discovery, ingest, refresh, extraction (Defuddle + linkedom), import, tagging, all behind store interfaces. It runs as a Node CLI and inside Deno Edge Functions (code).
- **Database**: Supabase Postgres. The declarative schemas in `supabase/schemas/` are the source of truth, with migrations next to them (code, per README). User tables are RLS-scoped to `auth.uid()`; the catalog (`feeds`, `items`) is readable by everyone; reads and multi-table writes go through `SECURITY DEFINER` functions called over RPC; internal tables live in the `private` schema (code).
- **Jobs**: pg_cron + pg_net call Edge Functions with a shared `x-worker-key`. The cron jobs are worker (every minute), importer (every minute), tagger (every 10 min) and cleanup jobs (code).
- **Classification**: Workers AI, today through a Cloudflare Worker called with `x-classify-key` (code). This moves to the REST API, called straight from the `tagger` Edge Function (see Planned Changes).
- **Mobile**: React Native 0.88, React 19, React Navigation (native stack + bottom tabs), TanStack Query with a persisted cache and offline mutation replay, FlashList, MMKV, WebView (code). Mutations have defaults registered centrally and use optimistic updates (code).
- **Auth**: Supabase anonymous auth, Apple, Google, email OTP (code).
- **Analytics**: PostHog with a typed event list. Session replay is off. JS crashes are sent as `$exception` (code).
- **Tests**: Vitest. Real feed fixtures with golden outputs, plus database tests on PGlite (code).
- **Environments**: development uses local Supabase. The app talks only to production.
- Everything above is fixed for 1.0: Supabase, React Native, TanStack Query, the pure core package, and Postgres functions for writes. The one change is that classification moves from the Worker to the REST API.

## Experience Principles (bonus)

These are read from the UI code (inferred as principles; the facts are from code):
- Calm and chronological: one reverse-chronological timeline with no ranking (code: ordered by `sort_at desc, id desc`).
- Resume where you left off: the position is saved per timeline, per tag and per feed page (code).
- Start without an account, and keep everything after sign-up (code).
- Taps feel instant: follows, saves and tags update optimistically and retry offline (code).
- Readable and private: the Reader runs no JavaScript, and appearance settings follow the user across devices (code).
- Accessibility: 44 pt tap targets, accessibility actions on cards, and spacing and justification options (code).

## Business Rules (bonus)

All from code:
- One `feeds` row per canonical URL. Other URLs map to it through `feed_aliases`. Items are unique on `(feed_id, item_key)`.
- Like and bookmark `created_at` can't be more than 5 minutes in the future. Items with likes or bookmarks can't be deleted (`ON DELETE RESTRICT`).
- An item has at most one bookmark per user, in at most one collection. A tag can only be attached to a feed the user follows (FK to `follows`).
- Reading positions only move forward.
- Fetch scheduling: the interval comes from posts in the last 7 days, clamped from 5 min (or 15 min under 3 followers) up to 24 h, with ±10% jitter. Health is `failing` after 3 consecutive errors, `slow` when the average fetch takes over 10 s, and `gone` 7 days after `gone_since`. A 429 or 503 pauses the rest of that host's batch. Only feeds that are followed or starter are fetched.
- Refresh requests: once per user per 5 min. They only move feeds not fetched in the last 10 min.
- Discovery is limited to 30 per user and 120 per IP per hour. Extraction is limited to 120 per user and 600 per IP per hour.
- Explore eligibility: not merged, not gone, and either `explore_override`, or safety `ok` with ≥ 2 followers. A topic is visible if it's `active`, or `proposed` with ≥ 3 eligible feeds at weight ≥ 0.5. A `rejected` topic never shows.
- Extraction cache: successes are kept for 30 days and failures retried after 1 day.
- Merge tokens expire after 15 minutes and work once.
- Guests are pruned after 365 days if inactive and empty.

## Algorithm (bonus)

- **Reader source** (`core/reader-source.ts`, code): if the site mode is `browser` → browser. Else if feed words ≥ 150 → feed. Else if the mode is `auto`, the extraction succeeded with score ≥ 0.5, and it has more words than the feed → extracted. Else feed if feed words ≥ 40, otherwise browser. The extraction score is `min(1, words/300) × (1 − link density)`.
- **Fetch interval** (`core/schedule.ts`, code): `clamp(604800 / posts_last_7_days, floor, 86400)`, where floor is 300 s, or 900 s when the feed has under 3 followers. No recent posts → 86400 s.
- **Inline suggestions** (code): while the user follows fewer than 3 feeds, take the most-followed eligible feed per visible topic (weight ≥ 0.5) that the user doesn't follow, and keep the top 3 by followers.

## Third-Party Integrations (bonus)

- **Supabase**: database, auth, Edge Functions, cron (code).
- **Cloudflare Workers AI**: feed safety and topic tagging (code). This is moving to the REST API (see Planned Changes). If it's down, the tagger counts failures and leaves feeds untagged, so they stay out of Explore (code + inferred).
- **Apple Sign In**: sign-in, plus refresh token storage for revocation on delete (code). If the revoke fails, the error is logged and deletion continues (code).
- **Google Sign-In** (code).
- **YouTube Data API**: video durations (code). Without a key, or on error, durations stay empty and the worker carries on (code).
- **PostHog**: product analytics and crash events (code).
- **Publishers' sites**: fetched with the User-Agent `BetterRSS/1.0 (+https://betterrss.app/contact)` (code).

## Open Questions (core)

None right now.
