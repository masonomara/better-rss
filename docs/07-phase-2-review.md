# Diff Review: Phase 2 — 1.0 Surface Cuts, Private Feeds & Reader Reliability

Reviewed branch `phase-2` (`8447cca`) against `master` (`b851fd5`) and [06-phase-2-plan.md](06-phase-2-plan.md) (Phase 2 of [03-scope.md](03-scope.md)).

Automated check run during review: `pnpm typecheck && pnpm test` passed (`tsc -p server`, mobile `tsc --noEmit`, `deno check`, and 703 tests across 114 suites with 0 failures).

## Findings

- [x] 1. **Bug (security/privacy) — `ExploreScreen` auto-discovers pasted URLs publicly before the user can toggle `"Private"`** (`apps/mobile/src/screens/ExploreScreen.tsx:25-45`, `apps/mobile/src/screens/ExploreScreen.tsx:67-79`):
  The inline `"Private"` switch currently appears whenever *any* URL is entered (`looksLikeUrl(trimmed)`, defaulting to `false`), so a user cannot enable it before pasting a URL. Meanwhile, `pastedUrl` debounces for `800 ms` (`DISCOVER_DELAY_MS`) and automatically triggers `useDiscover(discoverInput, false)` (`POST /api/add-feed` with `private: false`), and incoming `feed://` deep links (`route.params?.url`, lines 40–45) call `setForced(linked)` immediately with `isPrivate = false`. For any custom-domain private URL not auto-detected by `isPrivateFeedUrl`—the exact case the `"Private"` option exists to cover—the secret URL and its items are immediately ingested into `public.feeds` (`owner_id = null`), becoming readable by `anon` and all users, aliased in `public.feed_aliases`, and eligible for the tagger/Explore. Flipping the switch afterward only creates a second private row while leaving the leaked public row behind.
  - Fix: Remove the `800 ms` URL auto-discovery and inline `"Private"` switch. Instead, require explicit user action via a confirmation modal before calling `useDiscover`: submitting a URL (pressing Go, tapping an `"Add link"` row when `looksLikeUrl(trimmed)` is true, or opening a `feed://` deep link) opens a modal showing the URL where the user explicitly chooses public vs. private (or toggles `"Private"` and taps `"Add"`) before discovery runs. Avoid opening the modal mid-keystroke while the user is still typing a URL.
  - Files: `apps/mobile/src/screens/ExploreScreen.tsx`, `apps/mobile/src/components/SearchResults.tsx`, `apps/mobile/src/data/add-feed.ts`
  - Check: `pnpm typecheck && pnpm test` plus manual iOS check submitting a custom-domain private URL and a `feed://` deep link through the confirmation modal before discovery runs.

- [x] 2. **Bug — `merge_guest` crashes with `23505` if the account owns a merged private feed row with the same URL** (`supabase/migrations/20261229000003_functions.sql:381-389`, `supabase/migrations/20261229000002_tables_and_views.sql:46`):
  `feeds_url_owner_key` (`unique nulls not distinct (url, owner_id)`) applies to all rows, including rows left behind with `merged_into is not null` by `move_feed_url` (`20261229000003_functions.sql:885-887`). In `merge_guest`, `select id into v_afeed from public.feeds where owner_id = auth.uid() and url = v_gfeed.url and merged_into is null` returns `null` when the account's matching private row has `merged_into is not null`, causing the fallback `update public.feeds set owner_id = auth.uid() where id = v_gfeed.id` to fail with `23505` and abort the merge. Looking up without `merged_into is null` and resolving to the live target (`coalesce(merged_into, id)`) prevents the collision.
  - Files: `supabase/migrations/20261229000003_functions.sql`, `server/test/db/private-feeds.test.ts`
  - Check: `pnpm test server/test/db/private-feeds.test.ts server/test/db/guest.test.ts`

- [x] 3. **Bug — `ReaderScreen` flashes `"Couldn't load article"` when `useArticle` settles on `'browser'` before `useReader` finishes** (`apps/mobile/src/screens/ReaderScreen.tsx:127`):
  `if (reader.isError || (reader.isSuccess && !item) || (body === 'browser' && !item?.url))` evaluates `body === 'browser' && !item?.url` to `true` while `reader` is still pending (`item === undefined`) whenever `useArticle` returns `{ source: 'browser', ... }` first (for example from cache or a fast `site_rule` response). Instead of showing the loading spinner until `item.url` loads for the Safari handoff effect (`ReaderScreen.tsx:120-125`), it flashes `"Couldn't load article"` with no `"Open in browser"` button before dismissing to Safari. Guarding the third clause on `reader.isSuccess` (or `Boolean(item && !item.url)`) prevents the false error flash.
  - Files: `apps/mobile/src/screens/ReaderScreen.tsx`
  - Check: `pnpm typecheck`

- [x] 4. **Bug — `RCTNativeDevice.pickAvatar` leaves its JS promise unresolved on swipe-down dismissal (and renders transparent PNGs onto black)** (`apps/mobile/ios/BetterRSS/RCTNativeDevice.mm:13`, `apps/mobile/ios/BetterRSS/RCTNativeDevice.mm:119-125`, `apps/mobile/ios/BetterRSS/RCTNativeDevice.mm:144-170`):
  `RCTNativeDevice` only conforms to `PHPickerViewControllerDelegate` and does not conform to `UIAdaptivePresentationControllerDelegate` or set `picker.presentationController.delegate = self`. On iOS, interactively swiping down a `PHPickerViewController` sheet fires `presentationControllerDidDismiss:`, not `picker:didFinishPicking:`, leaving `pickAvatar()` hanging and `self.avatarResolve` retained until another pick is started. Separately (minor), `encodeAvatarImage:` sets `format.opaque = YES` without filling a white background before `[image drawInRect:drawRect]`, so transparent PNGs encode as JPEGs with a solid black background.
  - Files: `apps/mobile/ios/BetterRSS/RCTNativeDevice.mm`
  - Check: Rebuild iOS in Xcode and verify swiping down the photo picker resolves cleanly and transparent PNGs render on a clean background.

- [x] 5. **Bug — Apple/Google signup seeds `preferred_name` after `refreshSession()` without invalidating React Query `profileKey`** (`apps/mobile/src/auth/account.ts:59-72`, `apps/mobile/src/lib/session.ts:107`, `apps/mobile/src/lib/query.tsx:24`):
  In `continueWithProvider`, `await supabase.auth.refreshSession()` flips `user.is_anonymous` to `false` while `ProfileScreen` is mounted behind the Auth modal. Because linking keeps the same `user.id`, `session.ts:107` skips `queryClient.resetQueries()`, and `useProfile()` enables and queries `public.profiles` before the `upsert` on lines 65–67 completes. That query caches `null` as fresh for 30 s (`staleTime: 30_000`), and `account.ts` never invalidates `profileKey` afterward—so `ProfileScreen` shows the email instead of the seeded name, and opening `ProfileSettingsScreen` immediately latches `initialized.current = true` onto `null`.
  - Files: `apps/mobile/src/auth/account.ts`, `apps/mobile/src/data/profile.ts`
  - Check: `pnpm typecheck` plus manual Apple/Google signup check.

- [x] 6. **Bug (minor) — `ProfileSettingsScreen` overwrites user edits if `useProfile()` resolves after mount and flickers empty when cached** (`apps/mobile/src/screens/ProfileSettingsScreen.tsx:17-26`):
  `name` and `avatarData` initialize unconditionally to `''` and `null` instead of `profile.data?.preferred_name ?? ''` / `profile.data?.avatar_data ?? null`, and the `useEffect` populates them once `profile.isSuccess` becomes true without checking whether the user already typed a name or picked a photo.
  - Files: `apps/mobile/src/screens/ProfileSettingsScreen.tsx`
  - Check: `pnpm typecheck`

- [x] 7. **Missed task — Broken link & stale cleanup wording in `docs/03-scope.md`; `Success State` and `pnpm db:types` checks left unticked in `docs/06-phase-2-plan.md`** (`docs/03-scope.md:36`, `docs/03-scope.md:40`, `docs/06-phase-2-plan.md:240`, `docs/06-phase-2-plan.md:243-250`):
  - `docs/03-scope.md:40` links to `[private feeds design](06-private-feeds-plan.md)`, which does not exist (should link to `06-phase-2-plan.md`), and lines 36 and 40 still mention `"Count the existing feeds that match."` and `"cleanup of existing private URLs"`, which `06-phase-2-plan.md:10, 74` explicitly dropped because the database is unused and will be wiped and reset cleanly.
  - All 7 manual `Success State` checkboxes in `docs/06-phase-2-plan.md:243-250` remain unchecked (`- [ ]`), and regenerating `database.types.ts` via `pnpm db:types` against a reset local Supabase database (`06-phase-2-plan.md:240`) plus rebuilding the iOS app for the new `NativeDevice.pickAvatar` TurboModule (`06-phase-2-plan.md:262-263`) still need verification.
  - Files: `docs/03-scope.md`, `server/src/database.types.ts`, `apps/mobile/src/lib/database.types.ts` (manual iOS checkboxes in `docs/06-phase-2-plan.md` remain for device/simulator testing after Xcode rebuild)
  - Check: Fix the doc link/wording in `docs/03-scope.md`, run local Supabase reset + `pnpm db:types && pnpm typecheck && pnpm test`, and verify the 7 Success State flows on iOS.

- [ ] 8. **Outside plan (minor, justified supporting edits) — Two mobile files modified outside `Files to Change`** (`apps/mobile/src/auth/credentials.ts:41-46`, `apps/mobile/src/data/mutations.ts:104`):
  - `apps/mobile/src/auth/credentials.ts:41-46` adds `fullName: response.data.user.name ?? undefined` in `googleCredential()`. Not listed in `Files to Change` or Task B.4, but required for Approach #2 (`"When Apple or Google supplies fullName, best-effort seed preferred_name"`).
  - `apps/mobile/src/data/mutations.ts:104` adds `is_private: feed.is_private` to the optimistic follow cache entry. Not listed in `Files to Change` or Task F.4, but required so newly followed private feeds display the `"Private"` badge in `FollowsScreen` immediately before refetch.
  - Files: none (informational; both edits are warranted and should stay).
  - Check: `git diff master...HEAD -- apps/mobile/src/auth/credentials.ts apps/mobile/src/data/mutations.ts`

## My review
