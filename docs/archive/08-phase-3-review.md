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

- [x] **4. My collection I made called recipes disappeared from my app, but my other bookmarks stayed - it's like my bookmarks and local and everything else is tied to an account**
  - Findings: guest merge copies collections by name and re-points their bookmarks (`merge_guest`). Deleting a collection (Library, long press, Delete) moves its articles to Bookmarks, which matches "other bookmarks stayed". No code path drops a collection on its own.
  - QUESTION: What happened just before it disappeared? Did you sign in, log out, reinstall, or long-press it in Library? And were the recipe articles still in Bookmarks afterwards? Library data is tied to the signed-in or guest account by design (`00-goal.md`, "a private library").
  - Possible fix: compeltley merge the mason.omara apple and google accounts in supabase, duplicate the feeds, colelctions, likes etc. that shoudl fix it
  - Likely cause, given the fix above: Apple and Google sign-ins created two separate accounts, so "recipes" lives in the other one. The app has no account-to-account merge, only guest to account.
  - QUESTION: Merging two real accounts in production writes to live data and deletes one user, so it can't be undone. Which account should be kept (Apple or Google)? Should I write a one-off SQL script, modelled on `merge_guest`, for you to review and run yourself, rather than running it against production?
  - Answer: write the script for you to review and run.
  - Done: `scripts/merge-accounts.sql`. Fill in the two user ids (the lookup query is at the top) and run it in the SQL editor. It ends in ROLLBACK, so the first run only prints what it would move. Change the last line to COMMIT to apply it. It moves follows, tags, collections (by name, so "recipes" comes across), bookmarks, likes, reading position, settings if the kept account has none, the username if the kept account has none, the Apple token and the sign-in identities, then deletes the other account. Afterwards both Apple and Google sign in to the kept account. A phone signed in to the deleted account gets signed out; sign in again.
  - Files: `scripts/merge-accounts.sql`, `packages/server/test/db/merge-accounts.test.ts`.
  - Check: `packages/server/test/db/merge-accounts.test.ts` (dry run changes nothing; the commit run moves everything and deletes the other account). Not run against production; that's yours.

- [x] **5. Some of the in-app reading/articles just simply are not showing up or taking forever to load**
  - Cause: when the `article` function fails and the feed's own text is short, the reader shows a spinner forever.
  - Fix: on failure, show the feed's text if it has any, else open the article in the browser.
  - Files: `packages/core/src/reader-source.ts` (`readerBody`), `apps/mobile/src/screens/ReaderScreen.tsx`.
  - Check: `packages/core/test/reader-source.test.ts`, typecheck.
  - Not fixed here: offline, the reader also waits on `get_reader`, which isn't cached, so saved offline articles can't open without a connection. That needs reader metadata stored with the offline copy.

- [x] **6. The feed pages should have a link to the proper websites**
  - Files: `apps/mobile/src/components/FeedHeader.tsx` (a website link from `site_url`).
  - Check: typecheck; feed page on a device. (Typecheck passed; the device check hasn't been run.)

- [x] **7. The article card type is not at all reflective of the user's customizations, make sure the type aligns with the rest of the app**
  - Cause: cards read only the text size (`14 + delta`). Font, line spacing and letter spacing from the Aa sheet reach the reader but not the cards.
  - Fix: `cardText(prefs)` in core gives cards the chosen font, size, line height and letter spacing, the same values the reader uses. Title and summary use it in `ItemRow` and `VideoRow`.
  - Files: `packages/core/src/prefs.ts` (`cardText`), `apps/mobile/src/components/ItemRow.tsx`, `apps/mobile/src/components/VideoRow.tsx`.
  - Check: `packages/core/test/prefs.test.ts`, `apps/mobile/__tests__/card-type.test.tsx` (a card title uses the chosen font), typecheck.

- [x] **8. There should be 6 color options for light mode: Original, Quiet, Paper, Bold, Calm, and Focus, and then 6 for dark mode. The customizations should match Apple Books perfectly**
  - Conflict: `00-goal.md` (Reader and the Aa sheet) copies Apple Books' panel but is "fitted to six fonts and four colors": White, Paper, Grey, Night, with Night following dark mode. It also says "four colors" in the intro. Matching Books "perfectly" would also bring back what the goal left out: bold text, word spacing, margins and justification.
  - Files if approved: `packages/core/src/prefs.ts` (themes), a migration for the `preferences.theme` values, `apps/mobile/src/theme/tokens.ts` (12 palettes), `apps/mobile/src/screens/AppearanceScreen.tsx`, `packages/core/src/reader-html.ts`.
  - QUESTION: Should this replace the goal's four colors? If yes: themes only (6 light + 6 dark), or the full Books panel too (bold text, word spacing, margins, justification)? Existing White, Paper, Grey and Night users need a mapping. Is White → Original, Paper → Paper, Grey → Quiet, Night → dark Original right?
  - Answer: replace the goal's four colors with the whole Books panel, from font size and margins to letter spacing and line height. Don't necessarily carry over; copy Apple Books.
  - Research: Books' Themes & Settings has A/A size, six themes (Original, Quiet, Paper, Bold, Calm, Focus), each with a light and dark look and its own font, and Light/Dark/Auto. Customize Theme has a font list (Original, Athelas, Charter, Georgia, Iowan, New York, Palatino, San Francisco, Seravek, Times New Roman) and Bold Text. Its "Accessibility & Layout Options" switch unlocks sliders for line spacing, character spacing, word spacing and margins, plus Justify Text, and there's Reset Theme. Apple publishes no colors or slider values, so the palettes and steps here are close approximations. Focus's cream (#FFFCF4) comes from a measurement posted on Apple's developer forums. Sources: [Apple Support](https://support.apple.com/guide/books/ibks8923126d/mac), [iDownloadBlog](https://www.idownloadblog.com/2022/09/21/how-to-use-themes-in-books-app-on-ipad-iphone/), [Apple Developer Forums](https://developer.apple.com/forums/thread/730524), [Gadget Hacks](https://ios.gadgethacks.com/how-to/20-big-new-features-and-changes-coming-apple-books-your-iphone-0385075).
  - Left out: Books' "Original" (publisher) font and New York, because a feed has no publisher font and React Native can't name New York; brightness, page-turn style and multiple columns, which don't apply to a scrolling reader; per-theme saved customizations, where one set of customizations applies to whichever theme is chosen.
  - Tasks:
    - [x] 8.1 Core prefs: six themes with a default font and bold, eight Books fonts, bold, customize, line/character/word spacing and margin steps, justify; `readingStyle(prefs)` resolves the effective values; `cardText` uses it. Check: `packages/core/test/prefs.test.ts`.
    - [x] 8.2 Database: migration `20261215000008_phase3_books_panel.sql` (new values and columns; maps old themes and fonts and resets spacing), `merge_guest` and `scripts/merge-accounts.sql` copy the new columns, schema files and `database.types.ts` updated by hand (no Docker here). Check: `packages/server/test/db/prefs.test.ts` (including the old-to-new mapping), `guest.test.ts`, `merge-accounts.test.ts`. Not run: `supabase db schema declarative sync --no-apply` should print "No schema changes found" after `supabase db reset`, and `pnpm db:types` should leave `database.types.ts` unchanged. Both need Docker.
    - [x] 8.3 Reader: bold, word spacing, margins and justification in `readerHtml`. Check: `packages/core/test/reader-html.test.ts`.
    - [x] 8.4 App: 12 palettes (light and dark per theme), `useTheme` follows theme and appearance, prefs storage, and the Aa sheet rebuilt as Books' panel (A/A, theme tiles, Light/Dark/Auto, Customize Theme with font, Bold Text, the layout switch, step sliders, Justify Text, Reset Theme). Check: typecheck, `apps/mobile/__tests__/appearance.test.tsx`, Aa sheet on a device. (Typecheck and tests passed; the device check hasn't been run.)
    - [x] 8.5 Goal: update `00-goal.md` (the intro's "four colors" and the Aa sheet section) to the Books panel. Check: the goal and this item agree.
