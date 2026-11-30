# Phase 3 review

No screenshots in `docs/screenshots/` match these items. The goal is `00-goal.md` (there is no `01-goal.md`). None of the items conflicts with it.

- [x] **1. Export OPML button did nothing**
  - Cause: Phase 3 added `url` to `get_follows` but kept the persisted cache buster at `'phase-2'`, so follows restored from disk can lack `url`. `writeOpml` then throws on `escapeUTF8(undefined)`, and the button's promise has no `catch`, so nothing happens.
  - Files: `apps/mobile/src/lib/query.ts` (buster), `apps/mobile/src/screens/FollowsScreen.tsx` (show failures).
  - Check: `apps/mobile/__tests__/export-opml.test.tsx` (pressing Export when export fails shows an alert), typecheck.

- [x] **2. There's a weird refresh/flicker whenever I go to a page, like it was just pulled down to refresh**
  - Cause: lists pass `refreshing={query.isRefetching}`, which is true for every background refetch on mount, so the pull-to-refresh spinner shows on arrival.
  - Files: `apps/mobile/src/lib/use-pull-refresh.ts` (new), `components/FeedListRow.tsx` (`FeedRowList`), `screens/FeedPageScreen.tsx`, `screens/FollowsScreen.tsx`, `screens/SavedScreen.tsx`.
  - Check: `apps/mobile/__tests__/pull-refresh.test.tsx` (spinner only while a pull is running), typecheck.

- [x] **3. The feeds page with the export and import OPML should have the logos/icons**
  - Files: `apps/mobile/src/screens/FollowsScreen.tsx` (`FeedRow` shows `FeedImage`).
  - Check: typecheck; Follows screen on a device. (Typecheck passed; the device check hasn't been run.)

- [ ] **4. My collection I made called recipes disappeared from my app, but my other bookmarks stayed - it's like my bookmarks and local and everything else is tied to an account**
  - Findings: guest merge copies collections by name and re-points their bookmarks (`merge_guest`). Deleting a collection (Library, long press, Delete) moves its articles to Bookmarks, which matches "other bookmarks stayed". No code path drops a collection on its own.
  - QUESTION: What happened just before it disappeared? Did you sign in, log out, reinstall, or long-press it in Library? And were the recipe articles still in Bookmarks afterwards? Library data is tied to the signed-in or guest account by design (`00-goal.md`, "a private library").

- [x] **5. Some of the in-app reading/articles just simply are not showing up or taking forever to load**
  - Cause: when the `article` function fails and the feed's own text is short, the reader shows a spinner forever.
  - Fix: on failure, show the feed's text if it has any, else open the article in the browser.
  - Files: `packages/core/src/reader-source.ts` (`readerBody`), `apps/mobile/src/screens/ReaderScreen.tsx`.
  - Check: `packages/core/test/reader-source.test.ts`, typecheck.
  - Not fixed here: offline, the reader also waits on `get_reader`, which isn't cached, so saved offline articles can't open without a connection. That needs reader metadata stored with the offline copy.

- [x] **6. The feed pages should have a link to the proper websites**
  - Files: `apps/mobile/src/components/FeedHeader.tsx` (a website link from `site_url`).
  - Check: typecheck; feed page on a device. (Typecheck passed; the device check hasn't been run.)
