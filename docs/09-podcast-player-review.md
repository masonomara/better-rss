# Diff Review: Phase 3 — In-App Podcast Player

Reviewed branch `phase-3` (`b6c3f57`) against `master` and [08-podcast-player-plan.md](08-podcast-player-plan.md) (Phase 3 of [03-scope.md](03-scope.md)). 15 commits, 119 files.

Automated check run during review: `pnpm typecheck && pnpm test` passed (783 tests across 128 suites, 0 failures).

The forward migration `supabase/migrations/20261231000001_podcast_player.sql` was diffed function by function against the baselines. `ingest_feed`, `merge_guest`, `get_timeline`, `get_feed_items`, `get_saved`, and `item_cards` differ from `20261229000002`/`03` only by the planned media, duration, and playback lines. The grants are restated for the recreated functions.

## Findings

- [x] 1. **Bug (privacy) — Signing out can write the previous user's listening position into the next guest account** (`apps/mobile/src/lib/session.ts:103-105`, `apps/mobile/src/lib/player.ts:123-131`, `apps/mobile/src/data/playback.ts:52-58`, `apps/mobile/src/data/mutations.ts:25-35`):
  On `SIGNED_OUT`, `queryClient.clear()` runs first and `resetPlayer()` runs second. `resetPlayer` sets `card: null`, and the `usePlaybackSync` subscriber reads that as an episode change and calls `flush()`. Whenever the position has moved ≥ 1 s since the last save, `flush()` saves the old episode's position. That is the normal case when signing out mid-listen, because saves happen only every 15 s. Two things go wrong:
  - `onMutate` immediately writes `{ [itemId]: position }` into the playback cache that was just cleared. The next person on the phone sees "N min left" on that episode, which is exactly what `resetPlayer`'s comment says it prevents.
  - The first `set_playback` call goes out with no session and fails, because `anon` has no grant. `retry: 3` then retries after `startGuest()` has created a new anonymous session, so the position is stored in the new guest's `playback_state`. `deleteAccount` → `logOut` takes the same path.
  - Fix: tell `usePlaybackSync` not to flush on reset. Either flush before `signOut` in `logOut`/`deleteAccount`, or have `resetPlayer` set a flag that the subscriber checks, or have it update `lastSaved`/`card` before notifying. Also call `queryClient.getMutationCache().clear()` after `resetPlayer`.
  - Files: `apps/mobile/src/lib/player.ts`, `apps/mobile/src/data/playback.ts`, `apps/mobile/src/lib/session.ts`, `apps/mobile/test/session.test.ts`, `apps/mobile/test/player.test.ts` (new), `apps/mobile/test/fake-player-deps.ts` (new)
  - Check: `pnpm test apps/mobile/test/session.test.ts apps/mobile/test/player.test.ts` (a reset saves nothing; the player is reset before the query and mutation caches are cleared), then `pnpm typecheck`.
  - Done: the save logic moved from `usePlaybackSync` into `watchPlayback` in `player.ts`, which skips the flush when the card goes to null (only `resetPlayer` does that). `session.ts` now resets the player before `queryClient.clear()`, which also clears the mutation cache. Tests pass (`player.test.ts` is new) and so does the typecheck.

- [x] 2. **Bug (plausible) — Resuming an episode can start audio from 0:00 and save position 0 before the resume seek lands** (`apps/mobile/ios/BetterRSS/RCTNativeAudio.mm:169-183`, `:310-316`, `:329`, `apps/mobile/src/data/playback.ts:60`):
  `playEpisode` calls `load(…startAt)` and then `play()` straight away. Native `play` sets `player.rate` while the item is still loading. When the item becomes `ReadyToPlay`, AVPlayer starts playing at 0. At the same moment the KVO block clears `pendingSeek` (`:313`), starts the seek, and calls `emitStatus` before the seek finishes. Until the seek completes, `emitStatus` (`:329`) and the 1 s periodic observer report `currentTime` (≈0) instead of `pendingSeek`. On the JS side, `shouldSave(lastSaved = startAt, { position: 0, playing: true })` crosses the 15 s threshold, so a resume point of 0 is written to the server and the row shows the episode as unstarted. A later tick usually saves the real position again. If the app is killed in between, the newest-wins rule keeps the 0.
  - Fix: keep `pendingSeek` until the seek's completion handler fires, report it as the position until then, and defer applying `rate` until the resume seek finishes. Alternatively, seek the `AVPlayerItem` before handing it to the player.
  - Files: `apps/mobile/ios/BetterRSS/RCTNativeAudio.mm`
  - Check: no test setup exists for the native module. `xcodebuild` for the simulator compiles it. Then on the simulator, resume an episode saved at 20 min. Confirm that the first audible audio is near 20 min and that no `set_playback` call with `p_position_s` near 0 goes out (check the network log or `playback_state.updated_at`).
  - Done: `pendingSeek` now holds each seek's target until the seek's completion handler fires, and `position` reports it until then (also used for Now Playing and the remote skip commands). `play` holds the rate (`starting`, reported as playing and buffering) until the item is ready and the resume seek has landed. Verified on the simulator against local Supabase, using a 20 min resume point on a Planet Money episode and a trigger that logged every `playback_state` write. The writes after play were 1213 s and then 1228 s, with nothing near 0. Hearing where audio starts still needs a person listening.

- [x] 3. **Bug (plausible) — After switching episodes, a status event from the old episode can be credited to the new one** (`apps/mobile/src/lib/player.ts:78-95`, `apps/mobile/src/data/playback.ts:52-60`):
  `load()` switches `state.card` in JS synchronously, but native `load` runs later on the main queue. Native events are delivered to JS asynchronously, so a 1 s tick from the old item can arrive after the switch. `onStatus` then:
  - calls `remember(newCard.id, oldDuration)`, which stores the old episode's length for the new one
  - stores the old position in the new card's status

  `usePlaybackSync` sees `|oldPosition − startAt| ≥ 15` and saves the old episode's position against the new episode's `item_id`. The next real tick usually overwrites it.
  - Fix: tag each `load` with a token or URL, echo it in `AudioStatus`, and drop events whose token doesn't match the current load.
  - Files: `apps/mobile/specs/NativeAudio.ts`, `apps/mobile/ios/BetterRSS/RCTNativeAudio.mm`, `apps/mobile/src/lib/player.ts`, `apps/mobile/test/player.test.ts`
  - Check: `pnpm test apps/mobile/test/player.test.ts` (a stale-token status is dropped), `pnpm typecheck`, and `xcodebuild` for the simulator. Then on the simulator, switch episodes repeatedly while one is playing and confirm that no `set_playback` call carries the previous episode's position.
  - Done: JS counts loads and passes the count to native `load` as `token`. Native echoes it in every `AudioStatus` and sets it to 0 on `stop`. `onStatus` drops any event whose token isn't the current load's. The test passes, and so do the typecheck and the simulator build (after `pod install` regenerated codegen). On the simulator I switched six times between an episode resumed at 20 min and a fresh one. The logged writes were 1213, 1225, 1234, 1247, and 1258 s for the first episode, and 13, 22, and 35 s for the second. No write went to the wrong episode.

- [x] 4. **Bug (minor) — With duration 0, VoiceOver increment/decrement on the scrubber seeks to 0** (`apps/mobile/src/components/Scrubber.tsx:19`, `:28-29`):
  `step` clamps with `Math.min(duration, …)`. When `duration` is 0 (the feed had no `itunes:duration` and native hasn't reported one yet), every swipe in either direction rewinds the episode to the start. Touch dragging is already disabled in that state (`onStartShouldSetResponder={() => duration > 0}`), but the accessibility actions aren't.
  - Fix: skip the upper clamp when `duration <= 0`, or omit `accessibilityActions` until the duration is known.
  - Files: `apps/mobile/src/components/Scrubber.tsx`, `apps/mobile/src/lib/playback.ts` (the step moves here as a pure function), `apps/mobile/test/playback.test.ts`
  - Check: `pnpm test apps/mobile/test/playback.test.ts` and `pnpm typecheck`
  - Done: the step is now `stepTo` in `lib/playback.ts`, which only clamps to the end when the duration is known. A test reproduced the rewind to 0 and now passes, and so does the typecheck.

- [x] 5. **Bug (minor, refactor outside plan) — `refreshFeed` now marks a feed as failed when `record`/`moveUrl` throws after a successful save** (`server/src/refresh.ts:107-139`, `:78`):
  `persistFeed` now runs `store.record` and `store.moveUrl` (through `recordAndMove`) inside `refreshFeed`'s `try`. If either throws after `store.save` succeeds (for example, a `moveUrl` conflict), the `catch` turns it into a fetch failure and `recordAndMove` runs a second time with a failure outcome. Before the refactor these calls ran after the `try`, so the error propagated and the feed's health and backoff were left alone.
  - Fix: return the outcome from inside the `try` and call `recordAndMove` once, after it, as before.
  - Files: `server/src/refresh.ts`, `server/test/refresh.test.ts`
  - Check: `pnpm test server/test/refresh.test.ts server/test/ingest.test.ts`
  - Done (no code change): this doesn't reproduce. `failureOf` rethrows any error that isn't a `FetchError` or `NotAFeedError` (`refresh.ts:98`), and both stores throw plain `Error`s. So when `record` or `moveUrl` throws after a save, the error propagates, `recordAndMove` doesn't run again, and the feed's health is left alone, the same as before the refactor. I added a regression test in `refresh.test.ts` that makes `record` throw after the save and asserts this. Both test files pass.

- [x] 6. **Missed tasks — C.2 and D.4 are still open, along with three Success State boxes and two scope ticks** (`docs/08-podcast-player-plan.md:423-425`, `:472`, `:479`, `docs/03-scope.md`):
  - The lock-screen card, Control Center, AirPods removal, incoming-call interruption/resume, and lock-screen speed checks still need a real iPhone (`08-podcast-player-plan.md:437-440`).
  - C.3 step 4 says to tick **Background iOS audio playback** in `docs/03-scope.md`. It is still `[ ]`, which is consistent with C.2 being open. **Podcast view & player controls** (D.4 step 4) is also unticked.
  - Files: `docs/08-podcast-player-plan.md`, `docs/03-scope.md`
  - Check: Run the three open Success State checks on a device, then tick C.2, D.4, and both scope items.
  - Open: this needs a real iPhone. The simulator can't show the lock-screen card or Control Center, simulate a call interruption, or change audio routes. Left unticked.
  - Answer: move the real-iPhone checks to the Phase 5 UX audit. Done: the **Design system & screen-by-screen UX audit** item in `03-scope.md` now lists them. C.2, D.4, and both Phase 3 scope items are ticked, each with a note that these checks moved. The three Success State boxes in `08-podcast-player-plan.md` stay open and point to the audit.

- [x] 7. **Missed test — `get_timeline` is never asserted to return `media_url`** (`server/test/feed-page.test.ts:78-83`, `server/test/timeline.test.ts`):
  Verification (`08-podcast-player-plan.md:402`) and A.2 step 4 ask that both `get_feed_items` and `get_timeline` return `media_url`. Only `get_feed_items` is tested. `get_timeline` is security definer with its own select list, so it can drift independently.
  - Files: `server/test/timeline.test.ts`
  - Check: `pnpm test server/test/timeline.test.ts`
  - Done: added a `get_timeline` test that asserts `media_url` comes back for a followed feed's items. It passes.

- [x] 8. **Missed (minor) — The episode row's VoiceOver label doesn't use `spokenDuration`** (`apps/mobile/src/components/EpisodeRow.tsx:31`, `:46`, `:60`, `apps/mobile/src/lib/playback.ts:28-40`):
  Plan §4 (`08-podcast-player-plan.md:79`) and D.1's check say the label comes from `spokenDuration` (`lib/duration.ts`). The row instead uses the new `minutesLabel`/`episodeLabel` ("42 min", "1 hr 5 min left") for both the visible text and `accessibilityValue`. Either update the plan, or pass `spokenDuration` to `accessibilityValue`.
  - Files: `apps/mobile/src/lib/playback.ts`, `apps/mobile/src/components/EpisodeRow.tsx`, `apps/mobile/test/playback.test.ts`, `docs/08-podcast-player-plan.md`
  - Check: `pnpm test apps/mobile/test/playback.test.ts` (the spoken label spells out hours and minutes) and `pnpm typecheck`
  - Done: `episodeLabel(…, true)` spells out the units, and `EpisodeRow` uses it for the row label and the play button's `accessibilityValue`. The visible text stays "16 min left". I didn't use `spokenDuration`, because its seconds would be noise in a rounded label, and I updated plan §4 to say so. The test passes, and so does the typecheck. On the simulator the row now reads "Episode, 16 minutes left, The Rest of the Story, 2026".

- [x] 9. **Outside plan / plan drift — How the mini player is hosted, plus some native and store details, differ from the plan text** (`apps/mobile/src/navigation.tsx:71-85`, `:153`, `apps/mobile/ios/BetterRSS/RCTNativeAudio.mm:179-180`, `apps/mobile/specs/NativeAudio.ts:10`, `apps/mobile/src/lib/player.ts:9-10`, `:19-28`, `:51-59`):
  - Pushed screens each render their own `PlayerBar` through `Stack.Navigator screenLayout={withPlayerBar}` (commit `2d828dc`). The plan still describes a single bar under the stack chosen by `barHost(rootRoutes)` (`08-podcast-player-plan.md:82-83`, snippet 8, D.2 step 3).
  - Native `play` sets `player.rate` rather than calling `playImmediatelyAtRate:` (plan `:59`, C.1 step 3).
  - `AudioStatus` gained a `rate` field that isn't in snippet 5.
  - `player.ts` keeps a 300-entry `durations` map of native-measured lengths in MMKV (commit `166f2eb`), and `EpisodeRow` uses it for the row label. The plan doesn't mention it.
  - `navigation.tsx:149-151` wraps `onReady` in braces with no behavior change, and the `Stack.Screen` children at `:154-173` gained an extra indent level (nit).
  - Each change looks reasonable. Update the plan so it matches the code.
  - Files: `docs/08-podcast-player-plan.md`
  - Check: the plan's §4, snippet 5, snippet 8, C.1 step 3, and D.2 step 3 describe the code as it is after items 1–4.
  - Done: in the plan, §3 now covers the rate, the held resume, and the load token. §4 covers the per-screen `withPlayerBar` and the `durations` map. Snippet 5 gained `rate` and `token`, snippet 8 now shows `withPlayerBar` instead of `barHost`, and C.1 step 3, C.3 steps 1–2, and D.2 step 3 match the code. I dedented the `Stack.Screen` children in `navigation.tsx` and left the `onReady` braces alone, since they're harmless. Snippet 5's `getEnforcing` waits on the item 10 question. The typecheck passes.

- [x] 10. **Outside plan — Android launch support** (commit `b6c3f57`: `apps/mobile/specs/NativeAudio.ts:24`, `apps/mobile/specs/NativeDevice.ts`, `apps/mobile/src/lib/device.ts`, `apps/mobile/src/components/CardRow.tsx:7`, `apps/mobile/android/app/build.gradle:14-19`, `apps/mobile/android/settings.gradle`, and others):
  The plan lists Android as Phase 7 and out of scope (`08-podcast-player-plan.md:453`, D.4 out of scope). This branch switches both specs to `TurboModuleRegistry.get`, adds `device.ts` fallbacks (Safari → `Linking`, OPML export → `Share`, pickers → cancelled, Copy link hidden), hides episode rows behind `audioAvailable`, and repoints Gradle at the repo-root `node_modules`. It is low-risk, but it isn't in the plan.
  - Files: `docs/08-podcast-player-plan.md` (or revert `b6c3f57`)
  - Check: the plan names the Android launch support, or the commit is reverted.
  - **Question (conflicts with `01-goal.md`):** The goal says "Android and a web app are the same lower priority, and nobody works on them until iOS is up and running," and lists "No Android or web app until iOS is up and running" as a non-goal. `b6c3f57` is Android work. Keep it and add it to the plan (switching snippet 5 to `TurboModuleRegistry.get`), or revert it and restore `getEnforcing`? Keeping it costs little, because `get` plus `audioAvailable` is harmless on iOS. But it contradicts the goal as written, so either the goal or the branch should change.
  - Answer: keep it. Done: the plan's Android bullet now describes the launch support (`get`, `audioAvailable`, the `device.ts` fallbacks, and the Gradle path), and snippet 5 uses `TurboModuleRegistry.get`. `01-goal.md`'s non-goal now notes this exception.

- [x] 11. **Outside plan — Four refactor commits that come before the podcast work** (`3672b74`, `be1c348`, `7e1af68`, `6e63ca8`):
  - `3672b74` moves feed discovery into `server/src/ingest.ts` and changes how it behaves:
    - The `FEED_PROBES` fallback (`/feed`, `/rss`, `/atom.xml`, …) is gone.
    - The YouTube page `externalId` extraction (`pageFeedCandidates`) is gone.
    - The `not_modified` branch is gone.
    - A non-HTML, non-feed response now returns `no_feed` right away (`server/src/ingest.ts:124`, `:128`).

    Sites with no `<link rel="alternate">` can no longer be discovered. Confirm this is intended. It also adds `persistFeed`, which causes finding 5.
  - `be1c348` merges `auth/account.ts` and `auth/credentials.ts` into `lib/session.ts`.
  - `7e1af68` contains readability refactors: `DisclosureRow`, `PrivateBadge`, `coerceUrl` in both `url.ts` files, `failedExtraction`, and dropping the unused `looksLikeUrl`/`hasEnoughText`/`readerBody`/`uuid.ts`.
  - `6e63ca8` flattens `server/test/db/` into `server/test/`, deletes `discover.test.ts`/`security.test.ts`/`harness.test.ts`/`hash.test.ts`, and adds `session.test.ts`, `opml.test.ts`, and `reader-html.test.ts`.
  - None of these are in the plan. The tests still pass. The discovery change is the only one that changes user-visible behavior.
  - Files: `server/src/ingest.ts`, `server/test/ingest.test.ts` (only if the probes come back), `docs/08-podcast-player-plan.md`
  - Check: a decision on the discovery change; if the probes come back, `pnpm test server/test/ingest.test.ts`.
  - **Question:** Was it intended to drop the `FEED_PROBES` fallback, the YouTube page `externalId` extraction, and the `not_modified` branch? `01-goal.md` only says `add-feed` "finds the feed in the page", so this doesn't contradict it. But a site with no `<link rel="alternate">` (and a YouTube channel page without one) now gets "{domain} doesn't publish a feed." where it used to be found. If they should come back, I'll restore the probes and the YouTube extraction in `ingest.ts` with tests. The other three refactor commits need nothing.
  - Answer: restore them. Done: `discover` in `server/src/ingest.ts` again tries the YouTube channel feed found on a handle page (from `externalId` or the canonical link), then the page's alternate links, then `FEED_PROBES`, capped at `MAX_CANDIDATES`. I replaced the test that asserted no probing (it encoded the behavior that was reversed) with a probe-order test, and added three YouTube tests. Those failed first and pass now. I left `not_modified` out, because `discover` only runs for feeds that aren't in the catalog yet, so it never sends validators. A non-HTML response still returns `no_feed` right away. The ingest tests, the full suite (797), and the typecheck pass. Production gets this once the `api` Edge Function is redeployed.

## My review
