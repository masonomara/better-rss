# Better RSS Research

What it takes to get from today's code to the 1.0 App Store release described in [01-goal.md](01-goal.md). Researched 2026-12-20.

Most of the product is already built. Every core flow is in the code, and the stack is fixed for 1.0. So this doc doesn't re-argue Supabase or React Native. It covers the five Planned Changes, the App Store gate, and the risks. Each claim is tagged **(verified)** with a link, **(code)** for something I read in this repo, or **(inferred)** for my own judgment.

## Recommendation

1. **Check the tagger in production first.** Cloudflare's model page for `@cf/meta/llama-3.1-8b-instruct-fp8-fast` now says "deprecated, removed, or not found" **(verified, [model page](https://developers.cloudflare.com/workers-ai/models/llama-3.1-8b-instruct-fp8-fast/))**. The pricing page still lists the model **(verified, [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/))**. One developer reported an HTTP 200 from it on 2026-11-17 **(unverified third-party report, [search summary](https://github.com/decolua/9router/issues/5735))**. The goal's claim that "-fast variants stay active" comes from the May 2026 notice. That notice names `llama-3.1-8b-instruct-fast`, not `-fp8-fast`, and that model's page now also says "not available" **(verified, [May notice](https://developers.cloudflare.com/changelog/post/2026-05-08-planned-model-deprecations/), [model page](https://developers.cloudflare.com/workers-ai/models/llama-3.1-8b-instruct-fast/))**. Run `pnpm topics:tag` against production, or read the tagger's recent `log_worker_run` rows, before building the REST change. If the model returns `410` / `5028`, swap it while doing the REST fold. Cloudflare's suggested small replacements are `@cf/google/gemma-4-26b-a4b-it` and `@cf/qwen/qwen3.8-27b` **(verified, [Nov notice](https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/))**. `@cf/meta/llama-guard-3-8b` is still listed **(verified, [model page](https://developers.cloudflare.com/workers-ai/models/llama-guard-3-8b/))**.
2. **Do the three cuts and the classifier fold as small, separate changes.** They are deletions or one-file swaps with existing tests around them (profiles, topic states, staging switch, `workerClassifier` → REST classifier).
3. **Podcast audio: write a small iOS TurboModule over `AVPlayer`.** Don't add a player library. Today's options are a paid license, a frozen package, a beta, or pulling in the Expo runtime (see Options). The app already ships two hand-written TurboModules (`RCTNativeSafari`, `RCTNativeDevice`) **(code)**. A third one with play / pause / seek / rate, Now Playing info and remote commands is a known iOS pattern. It adds no dependency and keeps the "simple architecture" bar **(inferred)**. Revisit when Android starts. `@rntp/player` or `expo-audio` would make sense then.
4. **Video: play YouTube in the foreground only, inside the existing WebView, using YouTube's iframe embed.** YouTube's policies forbid background play: API clients "must not … create, include, or promote features that play content … from a background player" **(verified, [Developer Policies](https://developers.google.com/youtube/terms/developer-policies), [compliance guide](https://developers.google.com/youtube/terms/developer-policies-guide))**. So video gets no lock-screen controls and no Now Playing entry. Use a plain iframe page in `react-native-webview` with the HTTP Referer / app identity set as the Required Minimum Functionality page asks **(verified, [RMF](https://developers.google.com/youtube/terms/required-minimum-functionality))**. Skip `react-native-youtube-iframe`: its last release, 2.3.0, is from 2023 **(verified, [npm](https://npmjs.com/package/react-native-youtube-iframe))**.
5. **Put the player in 1.0 only if scope wants it.** Everything else on the 1.0 list is subtraction. The player is the only new feature and the only new native code. It's the clearest candidate for a 1.1 release line **(inferred)**.

## The data model change the player needs

The parser already reads enclosures. `RawItem.enclosures: { url, type }[]` comes from RSS, Atom `rel=enclosure` and JSON Feed attachments, and `detectKind` marks a feed `podcast` when at least half its items have `audio/*` enclosures **(code: `packages/core/src/parse.ts`, `normalize.ts:24`)**. But the audio URL is then thrown away. `items` has no media column, only `image_url` and `duration_s`, and `duration_s` is filled only for YouTube **(code: `supabase/schemas/public/tables/items.sql`, `videos_missing_duration.sql`)**.

Minimal additions (inferred):

- `items.media_url text` and `items.media_type text`: the first `audio/*` (or `video/*`) enclosure. Fill them in `normalize` and write them in `ingest_feed`. Existing podcast items get them on their next fetch only if the upsert updates those columns, so check that `ingest_feed` updates and doesn't just skip known items.
- Fill `items.duration_s` from `itunes:duration` (formats `HH:MM:SS`, `MM:SS` or plain seconds) in the pure core, with a fixture test.
- `playback_state(user_id, item_id, position_s, updated_at)`, RLS-scoped like `reading_state`, written through a `set_playback_position` function. Unlike reading position, it must be allowed to move backward (re-listening). Add it to `merge_guest` and the delete cascade.
- The podcast view is FeedPage filtered to a `podcast` feed with a play button per row. That's a screen variant, not a new route **(inferred)**.

## Options weighed

### Audio player

| Option | Status (verified) | Why not, or why |
| --- | --- | --- |
| **`@rntp/player` (react-native-track-player v5)** | Stable, New Architecture, background playback, lock screen, caching, sleep timer, progress sync ([release](https://newreleases.io/project/github/doublesymmetry/react-native-track-player/release/v5.0.0), [docs](https://rntp.dev/docs/)) | Commercial license required for "all other use", including revenue-generating apps. €99/month or €999/year, with a 6-month launch credit by invitation ([pricing](https://rntp.dev/pricing)). Whether a free app from a solo developer counts as personal use is unclear (see Open Questions). The most features, but a recurring cost for a free app. |
| **`react-native-track-player` 4.x** | Apache-2.0, frozen on the `v4` branch, no further updates ([docs](https://rntp.dev/docs/)) | The only bridgeless report I found is a 2024 issue saying it was incompatible ([issue](https://github-redirect.dependabot.com/doublesymmetry/react-native-track-player/issues/2293)). Unmaintained on RN 0.88. |
| **`react-native-video` v7** | Still beta (latest seen `7.0.0-beta.10`). v6 is the stable line ([migration doc](https://www.mintlify.com/TheWidlarzGroup/react-native-video/migration/v7-migration), [release](https://newreleases.io/project/npm/react-native-video/release/7.0.0-beta.10)) | v7 is built on Nitro, which the app already uses for MMKV (`react-native-nitro-modules` 0.37.2, code). It does background audio and lock-screen controls ([audio control](https://www.mintlify.com/TheWidlarzGroup/react-native-video/advanced/audio-control)). Beta is the blocker for a 1.0 App Store build. |
| **`expo-audio`** | Maintained per Expo SDK. Background playback plus `setActiveForLockScreen` metadata ([docs](https://docs.expo.dev/versions/latest/sdk/audio/)) | Needs the `expo` package and Expo Modules in this bare app. I couldn't confirm which Expo SDK targets RN 0.88. Adds a runtime for one feature. |
| **`react-native-audio-api`** (Software Mansion) | Has lock-screen info and a playback notification manager ([docs](https://docs.swmansion.com/react-native-audio-api/docs/system/playback-notification-manager)) | It's a Web Audio-style processing library. I found no guidance for streaming hour-long remote MP3s with resume. Wrong shape. |
| **Own TurboModule over `AVPlayer`** | Pattern already in the repo (code) | Recommended for iOS-only 1.0. Cost: about one small Swift/ObjC++ file plus an `audio` entry in `UIBackgroundModes`. `Info.plist` has none today (code). You own interruptions and route changes (headphones unplugged) yourself (inferred). |

### Video

- Foreground YouTube iframe in the existing WebView: recommended (above).
- Open the YouTube app via a universal link: simplest, but that's what "instead of the browser" was meant to replace (inferred).
- Direct `video/*` enclosures are rare in feeds (inferred). `AVPlayerViewController` could cover them later.

### Classifier fold

The REST endpoint and bearer-token shape in the goal match Cloudflare's own example for `llama-guard-3-8b` **(verified, [model page](https://developers.cloudflare.com/workers-ai/models/llama-guard-3-8b/))**. Cost is negligible. `llama-3.1-8b-instruct-fp8-fast` is listed at $0.045 per M input tokens and $0.384 per M output tokens, and Llama Guard at $0.484 per M input. The free allowance is 10,000 neurons a day **(verified, [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/))**. A replacement topic model will cost more per token. Run `pnpm cost:report` after a swap.

## App Store gate (verified)

- Builds uploaded since 2026-04-28 must use Xcode 26 and the iOS 26 SDK. Listed "required reason" APIs, including those in third-party SDKs, must have approved reasons in the privacy manifest ([Apple upcoming requirements](https://developer.apple.com/news/upcoming-requirements/)). `PrivacyInfo.xcprivacy` exists (code). Check that it covers MMKV, PostHog, Supabase and any player library added.
- Account deletion must be in the app, and Sign in with Apple tokens should be revoked through Apple's REST API ([5.1.1(v)](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)). Both are done (code). Guests have no account to delete, which fits the rule.
- Guideline 4.8: offering Google sign-in requires a privacy-preserving option as well. Sign in with Apple is the usual one and is already there ([guidelines](https://developer.apple.com/app-store/review/guidelines/)).

## Costs (verified)

- Supabase Pro: $25/month with 100,000 MAU, then $0.00325 per MAU. Anonymous sign-ins are included on every plan ([pricing](https://supabase.com/pricing), [MAU docs](https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users)). MAU counts users who sign in or refresh a token in the cycle. I found no statement saying anonymous users are excluded, so assume every active guest is one MAU **(inferred)**.
- Workers AI: see above.
- `@rntp/player`, if chosen: €999/year ([pricing](https://rntp.dev/pricing)).

## Hardest parts and main risks

1. **Tagger model retirement (high, possibly live now).** If the topic model is gone, no new feed gets tagged, so no new feed reaches Explore (code: `record_tagging` gates Explore eligibility via safety `ok`). The goal says the tagger "counts failures and leaves feeds untagged", so this fails silently.
2. **Player in the background (medium).** Audio interruptions (calls, Siri), route changes, saving position on background and kill, and keeping Now Playing in sync are where audio code breaks. Test on a device, not the simulator (inferred).
3. **YouTube policy (medium).** Any feature that keeps a YouTube video playing when it's off screen breaks the Developer Policies. This includes PiP of the iframe and audio continuing after backgrounding. iOS WebView media can keep playing in some configurations, so pause on blur and on background explicitly (inferred).
4. **Backfilling `media_url` (low).** Old podcast items get audio only if `ingest_feed` updates existing rows. Otherwise episodes already in the catalog stay unplayable (inferred, check `ingest_feed`).
5. **Toolchain (low).** Xcode 26 is mandatory for upload. RN 0.88 should build with it, but confirm on the release machine before the 1.0 archive (inferred).
6. **Mobile TypeScript version drift (low).** Root uses TypeScript 5.9.3 and `apps/mobile` uses `^6.0.3` (code). The goal says 5.9. Not a blocker, but the goal or the package is wrong.

## What I verified vs. inferred

- **Verified (linked above):** RNTP v5 license and price. RNTP v4 frozen. react-native-video v7 beta status. YouTube's background-play ban. Workers AI model pages, deprecation notices and prices. Xcode 26 / iOS 26 SDK upload rule. Apple 5.1.1(v) and 4.8. Supabase Pro price and MAU rule.
- **From code:** enclosures parsed but not stored. No `UIBackgroundModes`. Two existing TurboModules. Nitro already a dependency. TypeScript versions.
- **Inferred:** the native-module recommendation and its size. The data model additions. That guests count as MAU. The relative risk ratings. That the player is the natural 1.1 cut.

## Open questions

1. **Is the tagger working in production today?** That needs the production worker logs or a `pnpm topics:tag` run. Code can't answer it. If it's failing, should the replacement model be picked now (Gemma 4 26B or Qwen3.8 27B), ahead of everything else?
2. **Does the in-app player go in 1.0 or 1.1?** It's the only additive item on the list. Scope decides, but your preference shapes the plan.
3. **Native module or `@rntp/player`?** Would you pay €999/year (or apply for the 6-month launch credit) to get a mature player with Android, caching and a sleep timer, instead of maintaining about one small native file? It's also unclear whether a free app from a solo developer counts as "personal use" under RNTP's license. Their support address would have to answer that.
4. **Should video play inline in the card list, or full-screen on tap?** Inline embeds face YouTube's 200×200 minimum and autoplay-visibility rules ([RMF](https://developers.google.com/youtube/terms/required-minimum-functionality)).
5. **Should podcast playback position sync across devices** (a `playback_state` table, as proposed), **or stay on the device in MMKV?** Syncing matches how reading position works today, but it's one more table to merge and delete.
6. **Which TypeScript version is right for `apps/mobile`, 5.9 or 6.0?** The goal says 5.9, but the package says `^6.0.3`.
