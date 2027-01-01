# Diff Review: Phase 4 — In-App Video Player & Shorts Filter

Reviewed branch `phase-4` (`fe91cd8`) against `master` and [10-video-player-plan.md](10-video-player-plan.md) (Phase 4 of [03-scope.md](03-scope.md)). The branch also carries the Phase 3 podcast commits, which [09-podcast-player-review.md](09-podcast-player-review.md) already covers, so this review covers the 23 commits after `2b1ab83` (182 files, +5690 / −2784). The Phase 4 work itself is `f0dca69` (Shorts filter) and `bcad615` (Video screen), plus the doc ticks in `02e419c`.

Automated check run during review: `pnpm typecheck && pnpm test` passed (912 tests across 142 suites, 0 failures).

I diffed the forward migration `supabase/migrations/20270101000001_video_player.sql` function by function against `20261231000001_podcast_player.sql`:

- `get_timeline` and `get_feed_items` differ only by `p_shorts boolean default false` and the one filter line inside the per-feed scan, before the `limit`.
- `merge_guest` differs only by `show_shorts` in the preferences insert and select.
- The grants are restated for the new signatures, and `is_youtube_short` is in the authenticated allowlist in `rls.test.ts`.

Every task card (A.1–B.4) is done:

- The scope ticks are in place.
- The mobile changes match snippets 3–6.
- The changes listed under "Changes Made While Building" are all in the code.
- The tests the plan asked for exist: `timeline`, `feed-page`, `rls`, `prefs`, `guest`, `youtube`, and `player`.

## Findings

1. [x] **Bug (minor, hardening): the Video WebView's top-frame allowlist is a string-prefix match on an origin with no trailing slash** (`apps/mobile/src/screens/VideoScreen.tsx:125`, `apps/mobile/src/lib/youtube.ts:4`):
   `request.url.startsWith(EMBED_ORIGIN)` also accepts `https://com.masonomara.betterrss.example.com/…` and `https://com.masonomara.betterrss@example.com/…`. Either one would load as the top frame of a JavaScript-enabled WebView that has the `ReactNativeWebView.postMessage` bridge, instead of being handed to `openInApp`. To trigger it, the YouTube iframe (which needs a user gesture) or the `iframe_api` script would have to navigate the top frame, so the real risk is low. The bridge can only pause the video, fail the screen, or send analytics. Still, the check doesn't do what the plan says: "Only three things may load".
   - Fix: compare parsed origins, e.g. `new URL(request.url).origin === EMBED_ORIGIN`. The `https://www.youtube.com/embed/` prefix is fine as it is, because the host ends at `/`. Moving the check into a pure `allowedInPlayer(url, isTopFrame)` in `youtube.ts` would let `youtube.test.ts` cover it.
   - Files: `apps/mobile/src/screens/VideoScreen.tsx`, `apps/mobile/src/lib/youtube.ts`, `apps/mobile/test/youtube.test.ts`
   - Check: `pnpm test apps/mobile/test/youtube.test.ts` (the look-alike hosts are rejected, and the page's own origin and `/embed/` are allowed), then `pnpm typecheck`.
   - Done: `allowedInPlayer` in `youtube.ts` compares parsed origins; `VideoScreen` calls it. The new tests failed before the change and pass after; typecheck passes.

2. [x] **Outside plan / deploy: the branch now changes both Edge Functions, but the plan says it changes none** (`docs/10-video-player-plan.md:8`; `supabase/functions/worker/index.ts:44`, `:61`; `supabase/functions/api/index.ts:1-8`; `server/src/refresh.ts`, `server/src/safe-fetch.ts`, `server/src/article.ts`, `server/src/durations.ts`):
   The plan's deploy order is "`db push` first, then the app build". The refactor commits after the video work change code that is bundled into `api` and `worker`:
   - `safeFetch` blocks more address ranges (`4d04cdb`).
   - `refreshBatch` claims its own feeds (`54abd29`).
   - The figcaption stripper is gone (`dc41f01`).
   - The job signatures changed (`479f316`).
   - The helper modules were reshuffled (`71543b5`, `40f4523`, `f9a89ac`).

   Production keeps running the old functions until they are redeployed. Nothing in the migration depends on the new functions, so the order doesn't matter for correctness. But the plan's statement is now wrong, and the deploy needs a `supabase functions deploy api worker` step. `refresh.ts` and `durations.ts` now use `Map.groupBy`, which `deno check` doesn't verify at runtime.
   - Files: `docs/10-video-player-plan.md`
   - Check: the plan's deploy line names the function redeploy. After deploy, a `worker/refresh` call returns a `claimed` count and a non-null `durations`.
   - Done: the plan's deploy line now reads `db push`, then `supabase functions deploy api worker`, then the app build, with the post-deploy check. "Changes Made While Building" lists the refactor commits that reach the functions. The post-deploy check still runs at deploy time.

3. [x] **Outside plan (behavior change): the duplicate-figcaption stripper was dropped** (`dc41f01`, `server/src/article.ts:76-81`):
   Reader extraction no longer removes a long `<figcaption>` that repeats the body text. The commit says the one known site already has a feed site rule. Any other Ghost-style site will again show the article text twice in the Reader. This is Reader behavior from an earlier phase, not part of Phase 4.
   - Files: `server/src/article.ts`, `server/test/article.test.ts` (only if it comes back)
   - Check: a decision. If it comes back, revert `dc41f01`'s `article.ts` hunk and run `pnpm test server/test/article.test.ts`.
   - **Question:** Was dropping it intended for this branch, or should it wait for a Reader-focused change?
   - Decision: bring it back. Showing the text twice is a visible Reader bug on any Ghost-style site without a site rule, and the check is conservative (only captions over 80 words that mostly repeat the body) and small.
   - Done: `stripDuplicateFigcaptions` is back in `extract`. Its test now goes through `readArticle`, because `extract` is no longer exported; it failed before the restore and passes after. `dc41f01`'s fetch-boundary test stays. The plan no longer lists it as a change.

4. [x] **Outside plan (behavior change): a failed `claim_due_feeds` now throws out of the worker** (`54abd29`, `server/src/refresh.ts:170`, `supabase/functions/worker/index.ts:44`):
   The worker used to answer `500` with the Postgres message. Now the error escapes the `fetch` handler, and the Edge Runtime answers with its own generic 500. The message only appears in the function logs. Nothing is logged to `log_worker_run` in either case. This matches the other three jobs, as the commit says, but it changes what the cron caller sees.
   - Files: none unless the old response is wanted.
   - Check: a decision. This is probably fine as it is.
   - Decision: keep the throw in `refreshBatch`, and catch once in the worker's `fetch`: any job that throws is logged and answered with `500` and its message. All four jobs behave the same, and the caller (cron, a developer, or an agent with `curl`) sees the cause. The route is behind `x-worker-key`, so the message isn't exposed to the public.
   - Done: `security.test.ts` has a test where `claim_due_feeds` fails; it failed before the change (the error escaped) and passes after. The plan's note is updated.

5. [x] **Outside plan: the safeFetch address blocklist was widened** (`4d04cdb`, `server/src/safe-fetch.ts`, `server/src/pool.ts`):
   `isPublicAddress` now also rejects `::/96`, `fec0::/10`, 6to4 addresses that wrap a non-public IPv4 address, and IPv6 text with two `::`. It's covered by new `net.test.ts` and `safe-fetch.test.ts` cases. It's low risk and a security improvement, but it isn't in the plan. It reaches production only through the redeploy in finding 2.
   - Files: `docs/10-video-player-plan.md` (mention), or leave it for the `/security` review.
   - Done: mentioned in the plan's "Changes Made While Building", next to the redeploy it depends on.
