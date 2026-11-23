# Carry-over to Phase 2

From the Phase 1 build. Items already finished in Phase 1 are listed in `docs/spikes/phase-1-carryover.md` with a done mark.

## Discovery and catalog

- Cross-feed duplicates (F8): `get_timeline` does not collapse the same article reached through two feeds. Measure first.
- Item retention (F7): none. Saves reference items with `on delete restrict`, so a retention job needs to skip saved items.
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

## Operations

- The Free plan's 150 s Edge Function limit is far away at current numbers; recheck when the catalog passes a few thousand followed feeds.
- `worker:status` counts runs against all minutes of the window, but the tick skips minutes with nothing due. Compare against the number of minutes that had due feeds when the catalog is large.
- Split production from the dev project before Phase 3 (D17).
