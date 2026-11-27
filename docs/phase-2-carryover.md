# Carry-over to Phase 2

From the Phase 1 build. Items already finished in Phase 1 are listed in `docs/spikes/phase-1-carryover.md` with a done mark.

## Discovery and catalog

- Cross-feed duplicates (F8): `get_timeline` does not collapse the same article reached through two feeds. *(Measured 2026-11-25 on the hosted project: of 202 timeline items across 2 users with follows, 0 appear in another followed feed; 10 of the 1,412 starter items (0.7%) appear in a second feed. Under the 2% bar, so no collapse. Measure again once the beta has real follows.)*
- Item retention (F7): none. Saves reference items with `on delete restrict`, so a retention job needs to skip saved items. *(2026-11-25: 4,657 items, 15 MB with indexes. `pnpm worker:status` now prints the count and size; set a policy when `items` passes 1 GB.)*
- Guests and follower counts (F13): do guests count toward Popular, the Explore gate and similarity? Decide before counting followers.
- Section text is sometimes a tagline (`Al Jazeera` plus `Breaking News, World News and Video from Al Jazeera`). Decide whether the feed page shows it.
- Reddit: unreachable from Supabase egress (D16). Decide on authenticated access after the alpha's `add_feed_attempt` data.
- DNS pinning and a connect timeout apply only if the worker moves to Node.
- Starter feeds that read badly are fixed with `title_override` in `supabase/admin/override.sql`; a real admin view comes with the AI tagging report.

## Security

- CAPTCHA on anonymous sign-in, and per-IP limits beyond the dashboard setting.
- Rate limits on pull-to-refresh are per user; consider a global cap on `request_refresh` fan-out.
- The Apple client secret JWT in the Supabase dashboard expires about 180 days after 2026-11-23. Native sign-in does not use it; regenerate it before web sign-in exists.

## Auth

- Phase 1 polish deferrals (`docs/04-phase-1-polish.md`):
  - Add `retry` to the `save` and `follow` mutation defaults if rollbacks show up around a token refresh. Today a save made while the session is refreshing fails and rolls back.
  - `session_lost` is tracked when the server rejects a stored session. If it is ever non-zero, keep a copy of the last good session and restore it once the network recovers (a captive portal answering a refresh with a 200 page counts as a rejection to supabase-js).
  - First launch from a feed link: the guest may not exist yet, so the first `add-feed` call fails locally and the user taps Go again.

- Capture the auth error `code` for "identity already linked" before the sign-up flow branches on it (the alpha only saw the message).
- Spike C rows 6, 8, 9, 10 (email linking, kill mid-merge, second device, rate limit) were deferred.
- Guest cleanup job and handling a deleted guest on launch (the session handler already creates a fresh guest).

## App

- Reading position, "new since last time", Aa sheet, fonts, themes, tag chips, offline article text (Phase 3).
- The "building your feed" state for an empty cache and the save animation with a haptic (Phase 3 polish).
- An image proxy for card images, which today load straight from publishers.
- Full-screen swipe back in the reader (the native stack only swipes from the edge).
- The `follow.source` values for Phase 2 (`explore_popular`, `random`, `search`, `category`, `feed_page`, `opml`, `rec_card`) in `src/lib/analytics.ts`.
- Android: a Custom Tabs counterpart to `NativeSafari`.

## From the alpha

Tester requests from `docs/alpha-notes.md` (items 4, 8, 9, 10, 11) that need Phase 2 work. The parts that fit Phase 1 are in `docs/04-phase-1-polish.md`.

### One search box (alpha 4, the rest)

The keyboard change shipped in Phase 1 polish §4. The rest belongs to Phase 2 Search:

- Make the input at the top a dual search: typing searches the feeds already in the app and in the library.
- When the text is a URL, automatically show that URL's feed as a result.
- Done when: one input both searches existing feeds and resolves URLs.

### Card controls and the "…" menu (alpha 8, second half, and alpha 9)

- Add a small, subtle indicator that tapping the author, time or article information opens the website view.
- Left-align the card controls and add a "…" button for more options. Start with:
  - Share article
  - View the publication's feed (needs the Phase 2 feed page)
  - View the author's feed, where the feed provides one
- Goal doc Phase 3 "Polish" already lists context menus; build the "…" menu and the long-press menu from the same list of actions.

### Library rework (alpha 10)

- Like (favorite): sends the article straight to Liked Articles.
- Bookmark: the article can go into a folder.
- Library order: Liked Articles at the top, with Bookmarks and folders below.
- Feeds: move the list of followed feeds out of the Library and into the Profile (needs the Phase 2 Accounts screens).
- Builds on Phase 2 "Folders and tags, optional, in Library".

### The bookmark sheet (alpha 11)

- Tapping bookmark opens a bottom sheet listing, in order:
  1. Liked Articles (so an article can go there too)
  2. Bookmarks
  3. Each of the user's folders
  4. "New collection"
- Done when: bookmarking always asks where to save, and liking never does.
- Decide first: favorites become a recommendation signal in Phase 4 ("Favorites as a recommendation signal"). If a bookmark can also land in Liked Articles, either that path writes a real `favorites` row (so a like keeps one meaning) or Liked Articles is a view over both. Pick one before the schema for folders is written.

## Operations

- `supabase db schema declarative sync` works again: Phase 2 task 0.3 regenerated `supabase/schemas` with `declarative generate` (one file per object; extensions and cron jobs kept in `_cluster/`). A rename or data move is still a hand-written migration, checked by a `sync --no-apply` that reports no changes.
- `supabase db push` and `supabase functions deploy` need `--remote`/`--yes`: `db push` defaults to the local stack, and the CLI asks for consent in agent runs.

- The Free plan's 150 s Edge Function limit is far away at current numbers; recheck when the catalog passes a few thousand followed feeds.
- `worker:status` counts runs against all minutes of the window, but the tick skips minutes with nothing due. Compare against the number of minutes that had due feeds when the catalog is large.
- Split production from the dev project before Phase 3 (D17).
