# Carry-over to Phase 4

From Phase 3 (`06-phase-3-plan.md`). Phase 4 is "It knows you": similarity recommendations, Ignore, "Readers of X also follow", recommendation Follow cards, and favourites as a signal.

## Starts from

- `private.feed_followers` is the follower rule; `likes` is the like signal.
- `inline_suggestions()` is the cold-start source. Recommendation cards swap its query for the user's top recommendations; the slots (3, 8, 14), the `suggestion` row and `inline_impression { slot }` stay.
- `ExploreHome` rows take the Similar row; `get_feed` already returns what a "Readers of X also follow" strip needs on the feed page.
- Ignore is a new `ignores` table plus a line in `merge_guest` and a test (invariant 10).

## Deferred from Phase 3

- [ ] Image proxy (D25): card and article images load from publishers, who see the reader's IP. Revisit if the legal review or a user asks.
- [ ] Delete `supabase/templates/recovery.html` and its `config.toml` entry once no build older than 1.0 is in use (the passwordless sign-in never sends a recovery email). Check App Store Connect for the oldest build still active, then remove.
- [ ] CAPTCHA on anonymous sign-in (D22): only if the guests-per-day alert in `supabase/admin/guests.sql` fires.
- [ ] Reading position and tag chips on the web and Android (Phase 6): the same `reading_state` and `preferences` rows.
- [ ] Android bundles open equivalents for the six iOS system fonts (`FONTS` in `core/prefs.ts`).
- [ ] The extraction cache window and per-site rules come from `docs/legal.md`; revisit after the first month of `supabase/admin/sites.sql`.
- [ ] Item retention (F7) and cross-feed duplicates (F8): re-measure on production with 1.0 traffic.
