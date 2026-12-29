# Better RSS Research (Merged)

Merged 2026-12-28 from two inputs researched 2026-12-20 against [01-goal.md](01-goal.md):
- **Goal Research** (prior `docs/02-research.md`, preserved in git commit `7f54f86`)
- **Competitors Research** ([02-competitors-research.md](02-competitors-research.md), left unchanged)

Evidence tags: **(verified)** with a source link, **(third-party)** for secondary sources, **(code)** for facts read from this repo, and **(inferred)** for judgment.

---

## 1. Recommendation

1. **Verify the production tagger immediately, before writing any new code.** Cloudflare's model page for `@cf/meta/llama-3.1-8b-instruct-fp8-fast` now says "deprecated, removed, or not found" **(verified, [model page](https://developers.cloudflare.com/workers-ai/models/llama-3.1-8b-instruct-fp8-fast/))**, and `llama-3.1-8b-instruct-fast` (named in the May 2026 deprecation notice) also says "not available" **(verified, [May notice](https://developers.cloudflare.com/changelog/post/2026-05-08-planned-model-deprecations/), [model page](https://developers.cloudflare.com/workers-ai/models/llama-3.1-8b-instruct-fast/))**. Run `pnpm topics:tag` against production or inspect recent `log_worker_run` rows first. If it returns `410` / `5028`, swap to `@cf/google/gemma-4-26b-a4b-it` or `@cf/qwen/qwen3.8-27b` **(verified, [Nov notice](https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/))** while folding `workerClassifier` into the `tagger` Edge Function over REST, then re-check `pnpm cost:report`. `@cf/meta/llama-guard-3-8b` is still listed **(verified, [model page](https://developers.cloudflare.com/workers-ai/models/llama-guard-3-8b/))**.
2. **Ship 1.0 as the calm, zero-signup, server-backed reader — and push the in-app player to 1.1 unless scope explicitly requires it.** Every other 1.0 planned change is subtraction or a small swap with existing tests (cut profiles, cut unused topic states, drop the mobile staging switch, fold the classifier into `tagger`). Lead 1.0 with our verified market wedge: **no account to start, shared server catalog and sync (with `merge_guest`), no feed limit, free full-text extraction, offline bookmarks, timeline "left off" position instead of unread counts, and no AI in the reading surface** (keep AI behind the scenes for safety and Explore topics).
3. **When the player ships (1.1 target), build podcast audio as a small iOS TurboModule over `AVPlayer` with background playback from day one.** Every third-party RN audio option currently has a blocker (commercial €999/yr license, frozen/bridgeless-broken v4, beta v7, Expo runtime, or wrong API shape), whereas the app already has two hand-written TurboModules (`RCTNativeSafari`, `RCTNativeDevice`) **(code)**. Background playback is a must-have on day one because Inoreader puts it behind Pro; include scrubber, play/pause/seek/rate, Now Playing info, and remote commands, and keep queue/progress/duration parsing pure in `packages/core` (Vitest-tested). Re-check `react-native-video` v7 (Nitro-based) before coding if the player lands in 1.1, and revisit `@rntp/player` or `expo-audio` when Android starts.
4. **Play YouTube video in the foreground only, on tap inside the existing `react-native-webview` via YouTube's iframe embed — never in the background.** YouTube's policies prohibit background playback **(verified, [Developer Policies](https://developers.google.com/youtube/terms/developer-policies), [compliance guide](https://developers.google.com/youtube/terms/developer-policies-guide))**, so video gets no lock-screen controls, no Now Playing entry, and must pause explicitly on blur and background. Set the HTTP Referer / app identity per Required Minimum Functionality **(verified, [RMF](https://developers.google.com/youtube/terms/required-minimum-functionality))**, skip `react-native-youtube-iframe` (last release 2.3.0 in 2023, **verified, [npm](https://npmjs.com/package/react-native-youtube-iframe)**), and add a pure `packages/core` rule to exclude YouTube Shorts by default using existing worker-fetched durations.
5. **Copy selectively after 1.0, and skip public-identity features.** Candidate post-1.0 additions: Reeder-style keyword and media-type timeline filters (as an optional argument to `get_timeline` / extra tag chip) and Feeeed-style interest onboarding ("type or tap your interests") driven by our topic data. Do **not** copy Reeder's "Shared Feeds" or Inoreader's "Output feeds" (public identity conflicts with [01-goal.md](01-goal.md)), do not add unread badges, and do not add device-side fetching or iCloud sync.

---

## 2. Where the inputs agree

- **The in-app player is the cleanest 1.1 cut, keeping 1.0 focused and fast to ship.** Goal Research notes everything else on the 1.0 list is subtraction and the player is the only new feature and only new native code **(inferred)**. Competitors Research independently positions 1.0 around the already-built calm reader and names the podcast/video player as the top post-1.0 candidate (H2).
- **Background podcast audio is non-negotiable and requires iOS native work.** Goal Research details `UIBackgroundModes: audio`, a native player module, Now Playing info, remote commands, and on-device testing. Competitors Research confirms background audio is a paid Pro feature in Inoreader (and absent in Feeeed), making background playback essential from day one and noting it isn't verified until the native build compiles.
- **Keep logic pure in `packages/core` with thin native and RPC layers.** Goal Research puts `itunes:duration` parsing in pure `packages/core` with fixture tests and keeps the podcast view as a `FeedPage` variant rather than a new route. Competitors Research recommends putting player queue/progress logic, Shorts filtering, and future timeline filters in pure `packages/core` (Vitest) plus single arguments to existing RPCs, keeping the native layer thin (good for DX and AX).
- **Server-side fetching + `merge_guest` is the right architecture; keep AI behind the scenes.** Goal Research keeps the server-side Supabase stack fixed for 1.0 with Workers AI restricted to safety and topic classification. Competitors Research confirms on-device / iCloud sync causes rebuilds and complaints (Current, Reeder, Feeeed) and calm top-tier apps (Reeder, NetNewsWire, Current) keep AI summaries out of the reading surface.
- **Cost visibility (`pnpm cost:report`) is required to sustain a free product.** Goal Research flags Supabase MAU billing (assuming active guests count as MAU) and higher per-token costs if the deprecated topic model is swapped. Competitors Research notes that giving away full text, offline saves, and background audio works only because fetching and extraction are shared and rate-limited, and calls for keeping `pnpm cost:report` in the launch checklist.

---

## 3. Where they conflict

### 3.1 Audio player: custom `AVPlayer` TurboModule now vs. deferring library choice + chapter-marker scope

- **Goal Research:** Recommends writing a small custom iOS TurboModule over `AVPlayer` (play, pause, seek, rate, Now Playing, remote commands) now, rejecting every third-party RN player library on verified blockers (`@rntp/player` commercial license, RNTP v4 frozen/bridgeless-incompatible, `react-native-video` v7 beta, `expo-audio` Expo runtime, `react-native-audio-api` wrong shape). Does not include chapter markers.
- **Competitors Research:** Says to pick the player library in the player's plan and check its current API then, and cites Reeder's podcast player (including **chapter markers**, scrubber, and background playback) as setting the bar.
- **Pick & why:** **Plan around a custom iOS `AVPlayer` TurboModule, re-check `react-native-video` v7 only if the player ships in 1.1+, and keep v1 chapters out of the native module.** Every third-party library has a hard blocker today, while the repo already ships custom TurboModules (`RCTNativeSafari`, `RCTNativeDevice`) **(code)**. Deferring the player to 1.1 leaves room for a quick check on whether `react-native-video` v7 (built on Nitro, already in the app) has exited beta. For chapters, keep the native module small (scrubber, seek, rate, Now Playing, interruptions); if chapters are added later, RSS/Podcasting 2.0 chapter feeds can be parsed in pure `packages/core`, whereas embedded ID3/MP4 chapters require extra native `AVAsset` metadata code.

### 3.2 Video playback: foreground-only tap-to-open vs. inline playback in the feed

- **Competitors Research:** Highlights inline YouTube playback in Feeeed and Current, and unified timeline video playback in Reeder, alongside an exclude-Shorts default.
- **Goal Research:** Highlights YouTube's strict background-play ban **(verified, [Developer Policies](https://developers.google.com/youtube/terms/developer-policies), [compliance guide](https://developers.google.com/youtube/terms/developer-policies-guide))** and notes that inline embeds inside a card list must satisfy YouTube's 200×200 minimum size and autoplay-visibility rules **(verified, [RMF](https://developers.google.com/youtube/terms/required-minimum-functionality))**, plus explicit pause on blur/background because iOS WebView media can otherwise keep playing.
- **Pick & why:** **Play YouTube in a foreground player view opened on tap (not inline inside `FlashList` cards), explicitly paused on blur and app background, with a pure `packages/core` Shorts filter.** Inline WebViews inside a scrolling list risk RMF size/visibility violations, scroll jank, and unintended background audio, while a tap-to-open foreground WebView iframe stays simple, policy-safe, and still replaces the external browser.

### 3.3 Pricing posture: permanently free vs. cheap future subscription (H6) and library licensing

- **Goal Research:** Treats the app as free (per [01-goal.md](01-goal.md)), warns that every active anonymous guest likely counts toward Supabase's 100,000 MAU limit ($0.00325/MAU after that), and rules out `@rntp/player` (€999/yr) partly because it adds a recurring cost to a free app and has an ambiguous "personal use" clause for solo free apps.
- **Competitors Research:** Recommends marketing free full text, offline saves, no account, and no feed limit on the App Store, while also recording hypothesis H6 (charge later like Reeder's $1.99/mo or $14.99/yr if `pnpm cost:report` shows per-user cost growing faster than expected).
- **Pick & why:** **Ship 1.0 completely free with zero recurring player-library fees (custom `AVPlayer` module), and describe what is free today in App Store copy without promising "free forever."** That keeps 1.0 aligned with [01-goal.md](01-goal.md), avoids locking into an `@rntp/player` license that would break if revenue is ever introduced, and preserves optionality if `pnpm cost:report` ever triggers H6.

### 3.4 Tagger / Explore topic pipeline: assumed working vs. potentially broken in production right now

- **Competitors Research:** Treats server-side safety and topic tagging as a working, settled advantage ("Keep AI behind the scenes: safety and topic tagging for Explore, as now") and proposes reusing topic data for post-1.0 interest-based onboarding.
- **Goal Research:** Verified that `@cf/meta/llama-3.1-8b-instruct-fp8-fast` and `llama-3.1-8b-instruct-fast` now show as deprecated/removed/unavailable on Cloudflare's model pages, meaning new feeds could already be failing silently in production and never entering Explore.
- **Pick & why:** **Treat Goal Research's finding as P0.** Check production `log_worker_run` / run `pnpm topics:tag` before doing any Explore, tagger-fold, or onboarding work.

---

## 4. Facts and findings that appear in only one input

### 4.1 Only in Goal Research (prior `docs/02-research.md`, commit `7f54f86`)

#### Tagger model deprecation & classifier REST fold
- `@cf/meta/llama-3.1-8b-instruct-fp8-fast` model page says "deprecated, removed, or not found" **(verified, [model page](https://developers.cloudflare.com/workers-ai/models/llama-3.1-8b-instruct-fp8-fast/))**, though the pricing page still lists it at $0.045/M input tokens and $0.384/M output tokens **(verified, [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/))**, and one developer reported HTTP 200 on 2026-11-17 **(third-party, [search summary](https://github.com/decolua/9router/issues/5735))**.
- The May 2026 deprecation notice names `llama-3.1-8b-instruct-fast` (not `-fp8-fast`), and that model's page now also says "not available" **(verified, [May notice](https://developers.cloudflare.com/changelog/post/2026-05-08-planned-model-deprecations/), [model page](https://developers.cloudflare.com/workers-ai/models/llama-3.1-8b-instruct-fast/))**.
- Cloudflare's suggested small replacements are `@cf/google/gemma-4-26b-a4b-it` and `@cf/qwen/qwen3.8-27b` **(verified, [Nov notice](https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/))**; a replacement topic model will cost more per token, so re-run `pnpm cost:report` after swapping.
- `@cf/meta/llama-guard-3-8b` is still listed at $0.484/M input tokens, and the REST endpoint + bearer-token shape in [01-goal.md](01-goal.md) matches Cloudflare's example **(verified, [model page](https://developers.cloudflare.com/workers-ai/models/llama-guard-3-8b/), [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/))**. Workers AI free allowance is 10,000 neurons/day **(verified, [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/))**.
- Because `record_tagging` gates Explore eligibility on safety `ok` **(code)** and the tagger counts failures while leaving feeds untagged, a retired topic model fails silently and stops new feeds from reaching Explore.

#### Data model changes needed for the player
- The parser already reads enclosures: `RawItem.enclosures: { url, type }[]` from RSS, Atom `rel=enclosure`, and JSON Feed attachments, and `detectKind` marks a feed `podcast` when at least half its items have `audio/*` enclosures **(code: `packages/core/src/parse.ts`, `packages/core/src/normalize.ts:24`)**.
- The audio URL is currently discarded: `items` has no media column, only `image_url` and `duration_s`, and `duration_s` is filled only for YouTube **(code: `supabase/schemas/public/tables/items.sql`, `videos_missing_duration.sql`)**.
- Minimal proposed schema/code additions **(inferred)**:
  - `items.media_url text` and `items.media_type text` (first `audio/*` or `video/*` enclosure), populated in `normalize` and written in `ingest_feed`. Verify `ingest_feed` updates these columns on upsert so existing podcast items get backfilled on their next fetch instead of skipping known rows.
  - Parse `itunes:duration` (`HH:MM:SS`, `MM:SS`, or plain seconds) into `items.duration_s` in pure `packages/core` with a fixture test.
  - `playback_state(user_id, item_id, position_s, updated_at)` with RLS like `reading_state`, written via `set_playback_position` (must allow moving backward for re-listening, unlike `reading_state`), added to `merge_guest` and account delete cascade.
  - Podcast view as a `FeedPage` screen variant (filtered to a `podcast` feed with a play button per row), not a new route.

#### Audio & video options weighed
| Option | Status (verified) | Assessment |
| --- | --- | --- |
| **`@rntp/player` (react-native-track-player v5)** | Stable, New Architecture, background playback, lock screen, caching, sleep timer, progress sync ([release](https://newreleases.io/project/github/doublesymmetry/react-native-track-player/release/v5.0.0), [docs](https://rntp.dev/docs/)) | Commercial license required for "all other use" including revenue-generating apps: €99/month or €999/year, with a 6-month launch credit by invitation ([pricing](https://rntp.dev/pricing)). Unclear whether a free app from a solo developer counts as personal use. |
| **`react-native-track-player` 4.x** | Apache-2.0, frozen on `v4` branch, no further updates ([docs](https://rntp.dev/docs/)) | Only bridgeless report found is a 2024 issue calling it incompatible ([issue](https://github-redirect.dependabot.com/doublesymmetry/react-native-track-player/issues/2293)). Unmaintained on RN 0.88. |
| **`react-native-video` v7** | Beta (latest seen `7.0.0-beta.10`); v6 is stable ([migration doc](https://www.mintlify.com/TheWidlarzGroup/react-native-video/migration/v7-migration), [release](https://newreleases.io/project/npm/react-native-video/release/7.0.0-beta.10)) | Built on Nitro, already in this app for MMKV (`react-native-nitro-modules` 0.37.2, **code**). Supports background audio and lock-screen controls ([audio control](https://www.mintlify.com/TheWidlarzGroup/react-native-video/advanced/audio-control)). Beta status blocks a 1.0 App Store build. |
| **`expo-audio`** | Maintained per Expo SDK; background playback + `setActiveForLockScreen` metadata ([docs](https://docs.expo.dev/versions/latest/sdk/audio/)) | Requires `expo` and Expo Modules in this bare app; unconfirmed which Expo SDK targets RN 0.88; adds a runtime for one feature. |
| **`react-native-audio-api`** (Software Mansion) | Lock-screen info and playback notification manager ([docs](https://docs.swmansion.com/react-native-audio-api/docs/system/playback-notification-manager)) | Web Audio-style processing library; no guidance for streaming hour-long remote MP3s with resume; wrong shape. |
| **Own TurboModule over `AVPlayer`** | Matches existing `RCTNativeSafari` and `RCTNativeDevice` (**code**) | Recommended for iOS-only 1.0: ~1 small Swift/ObjC++ file + `audio` in `UIBackgroundModes` (`Info.plist` has none today, **code**). Must own interruptions (calls, Siri), route changes (headphones unplugged), saving position on background/kill, and Now Playing sync; test on physical device, not simulator **(inferred)**. |

- Video alternatives considered: foreground YouTube iframe in existing WebView (recommended); opening YouTube via universal link (simplest, but defeats "instead of the browser", **inferred**); `react-native-youtube-iframe` (skipped — last release 2.3.0 in 2023, **verified, [npm](https://npmjs.com/package/react-native-youtube-iframe)**); direct `video/*` enclosures are rare and can use `AVPlayerViewController` later **(inferred)**.

#### App Store gate (verified)
- **Xcode 26 & iOS 26 SDK:** Mandatory for uploads since 2026-04-28; listed "required reason" APIs (including in third-party SDKs) must have approved reasons in the privacy manifest ([Apple upcoming requirements](https://developer.apple.com/news/upcoming-requirements/)). `PrivacyInfo.xcprivacy` exists **(code)** — verify it covers MMKV, PostHog, Supabase, and any player library added. Confirm RN 0.88 archives cleanly on Xcode 26 before 1.0 **(inferred)**.
- **Account deletion & Apple revoke (Guideline 5.1.1(v)):** In-app account deletion and Sign in with Apple REST token revocation required ([5.1.1(v)](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)). Both done **(code)**; guests have no account to delete, which fits the rule.
- **Sign in with Apple alongside Google (Guideline 4.8):** Offering Google sign-in requires a privacy-preserving option; Sign in with Apple is already present ([guidelines](https://developer.apple.com/app-store/review/guidelines/)).

#### Infrastructure costs & repo drift
- **Supabase Pro:** $25/month with 100,000 MAU, then $0.00325/MAU; anonymous sign-ins included on every plan **(verified, [pricing](https://supabase.com/pricing), [MAU docs](https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users))**. MAU counts any user who signs in or refreshes a token in the billing cycle; with no stated exclusion for anonymous users, assume every active guest counts as 1 MAU **(inferred)**.
- **Mobile TypeScript version drift:** Root uses TypeScript `5.9.3` while `apps/mobile` uses `^6.0.3` **(code)**; [01-goal.md](01-goal.md) says `5.9`.

---

### 4.2 Only in Competitors Research ([02-competitors-research.md](02-competitors-research.md))

#### Market comparison table (checked 2026-12-20)
| Product | Price (US) | Account to start | Where feeds are fetched | Discovery | Full text | Podcast / video | AI |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Better RSS** | Free | No (anonymous guest) | Shared server catalog | Explore: topics, popular, random, inline suggestions | Free, cached server extraction | Browser today, in-app player planned | Server-side safety and topics only |
| [Reeder](https://reeder.app/) | Free, plus $1.99/mo or $14.99/yr ([App Store](https://apps.apple.com/us/app/reeder/id6475002485)) | Not mentioned; iCloud | Device, iCloud sync | Shared Feeds, Filters; no recommendations | "Reader View" | Unified timeline, podcast player with chapters | None |
| [NetNewsWire](https://netnewswire.com/) | Free, open source | No | Device, or a sync service (Feedbin, Feedly, Inoreader…) | None listed | Reader view | Not listed | None |
| [Feeeed](https://apps.apple.com/us/app/feeeed/id1600187490) | Free, no purchases | No ("no servers, no accounts") | Device only, no sync | Curated catalog, chatbot that recommends feeds, "generate feed" from interests | Reader mode | YouTube plays in feed; "no built-in podcast player" | Free summaries, daily briefing |
| [Current](https://apps.apple.com/ca/app/current-reader/id6758530974) | $12.99 once | No for local feeds | Device + iCloud, or a sync service | Not listed | "Full-text article extraction" | YouTube plays inline | None |
| [Inoreader](https://www.inoreader.com/pricing) | Free (150 feeds); Pro $9.99/mo or $7.50/mo yearly | Yes | Server | Feed finder, top feeds, global search, trending (Pro) | "Load full content" free; persistence Pro | Background audio, transcripts (Pro) | Summaries, tags, reports (Pro) |
| [Feedly](https://help.feedly.com/article/140-what-is-the-difference-between-feedly-basic-pro-and-teams) | Free (100 sources); Pro / Pro+ / Enterprise ([third-party prices](https://www.readless.app/blog/feedly-pricing-2026-free-vs-pro-limits)) | Yes | Server | AI Feeds, RSS Builder (Pro+) | Not checked | Not checked | Feedly AI (Pro+) |
| [Readwise Reader](https://readwise.io/pricing) | No free plan; $9.99/mo yearly for full Readwise, $7.99 Reader only | Yes | Server | None; read-later first | Yes | YouTube saves, text to speech | Ghostreader summarize, explain, translate |

#### Product-by-product evidence
- **Reeder** **(verified: [reeder.app](https://reeder.app/), [App Store](https://apps.apple.com/us/app/reeder/id6475002485))**: Free + $1.99/mo or $14.99/yr; iPhone, iPad, Mac; "Data Not Collected"; unified timeline (feeds, videos, podcasts, social); iCloud sync (subscriptions, timeline position, tagged items; no third-party sync); "Filters" (keyword, media type, feed type); "Shared Feeds" (public tag feeds); podcast player with chapter markers & scrubber, better YouTube detection, exclude-Shorts setting, custom in-app browser (v2026.12, Nov 28; Reddit support removed); 4.3 stars from 942 ratings. **Third-party:** 10-feed free cap with no OPML import ([Feeder, Sept 2026](https://feeder.co/knowledge-base/rss-basics/feedly-vs-reeder/)); old app continues as one-time-purchase Reeder Classic. Gaps we beat: empty first launch (no discovery) and iCloud-only sync (no Android/web).
- **NetNewsWire** **(verified: [netnewswire.com](https://netnewswire.com/))**: Free, open source; Mac, iPhone, iPad; reader view; sync via iCloud, Feedbin, Feedly, BazQux, Inoreader, NewsBlur, The Old Reader, FreshRSS. **Third-party / blog:** v7 shipped early 2026 with Liquid Glass design ([AlternativeTo](https://alternativeto.net/news/2026/2/netnewswire-7-0-launches-with-liquid-glass-design-performance-enhancements-and-bug-fixes), [NetNewsWire blog](https://netnewswire.blog/2026/01/27/netnewswire-for-mac.html)). Price anchor: free iOS reader with no account is normal. Gaps we beat: no discovery, client-only rather than a hosted service.
- **Feeeed** **(verified: [App Store](https://apps.apple.com/us/app/feeeed/id1600187490))**: Free, no ads/purchases; "100% private and on-device (no servers, no accounts, nothing leaves your device)"; curated topic catalog, feed-recommendation chatbot, "tap 'generate feed', type or tap your interests" onboarding, free AI summaries, daily briefing, YouTube in feed, "no built-in podcast player". **Third-party:** 4.8 stars from 1.3K reviews ([App Pricing Lab](https://apppricinglab.com/app/apple/1600187490)). Closest competitor — validates no-account, discovery-first on iOS. Gaps we beat: no sync, no shared server (every device polls, no shared extraction/tagging), no podcast player.
- **Current** **(verified: [App Store](https://apps.apple.com/ca/app/current-reader/id6758530974))**: $12.99 once, "No subscription. No ads. No tracking." Local RSS with no account, iCloud sync or sync services, full-text extraction, inline YouTube, "'building your river' animation for cold starts" (mirrors our "Building your feed"). Several reviews cite unreliable iCloud sync (developer reports sync was "completely rebuilt").
- **Inoreader** **(verified: [pricing](https://www.inoreader.com/pricing))**: Free forever (150 feeds); Pro $9.99/mo or $7.50/mo yearly (holiday promo $3.75), 2,500 feeds. Pro-only: "Full content persistence", "Offline reading", "Background audio player", "Enhanced podcasts and videos", AI summaries/tags/reports, hourly guaranteed refresh, personal API key, trending. Free includes "Load full content", 10 translations/day, 5 TTS articles/day. Discovery: feed finder, top feeds, global search, trending (Pro). Requires account to start.
- **Feedly** **(verified: [help article, Oct 2024](https://help.feedly.com/article/140-what-is-the-difference-between-feedly-basic-pro-and-teams))**: Free, Pro, Pro+ (Feedly AI feeds, RSS Builder for sites without RSS), Enterprise (threat/market/competitive intelligence). **Third-party** (feedly.com/pricing didn't load): Free up to 100 sources, Pro ~$6.99/mo, Pro+ $12.99/mo or $99/yr ([ReadLess](https://www.readless.app/blog/feedly-pricing-2026-free-vs-pro-limits), [SocialRails](https://socialrails.com/blog/feedly-pricing)). Lesson: RSS Builder shows user demand when discovery fails (we already log those domains to `requested_domains`).
- **Readwise Reader** **(verified: [pricing](https://readwise.io/pricing))**: No free plan, 30-day trial; full Readwise $9.99/mo yearly, Reader-only $7.99. RSS, newsletters, YouTube, PDFs, EPUBs, TTS, Ghostreader AI (summarize, explain, translate), plus MCP server, CLI, and API. Read-later first (maps to Library, not timeline); its MCP/CLI/API mirrors our AX principle of agent-runnable scripts and PGlite tests.

#### UX & positioning takeaways, gaps not checked, and hypotheses
- **First-run UX:** Only Better RSS and Feeeed show content before setup. Keep the starter timeline; Feeeed's interest picker ("type or tap your interests") is a post-1.0 candidate that could outperform inline suggestions at positions 3, 8, and 14 using our existing topic data.
- **Not checked in Competitors Research:** download/revenue figures for any competitor, Reeder's reader-view depth, Feedly's full-text and podcast handling, Android behaviour.
- **Competing hypotheses (with confidence & falsifiers):**
  - **H1 (medium-high):** "Free, no account, server-backed" is the wedge. *Changes if:* reviews/App Store data show users don't value no-account starts, or Feeeed adds sync.
  - **H2 (medium):** Podcast & video player is the next most valuable feature after 1.0. *Changes if:* PostHog shows few podcast/video opens, or users ask for filters more than playback.
  - **H3 (medium-low):** Interest-based onboarding beats inline suggestions. *Changes if:* PostHog first-session follow rate for guests under 3 follows is already strong.
  - **H4 (medium):** Skip AI summaries. *Changes if:* AI summaries become table stakes in free iOS readers (as Feeeed hints) or reviews ask for them.
  - **H5 (low-medium):** Keyword and media-type filters are worth adding. *Changes if:* users ask for mute words or heavily use tag chips.
  - **H6 (low):** Charge later like Reeder (cheap subscription); out of scope for 1.0 by [01-goal.md](01-goal.md). *Changes if:* `pnpm cost:report` shows per-user cost growing faster than expected.

---

## 5. Decisions I need to make

1. **Production tagger check & replacement model** — Run `pnpm topics:tag` / inspect production `log_worker_run` logs. If `@cf/meta/llama-3.1-8b-instruct-fp8-fast` is failing (`410`/`5028`), pick `@cf/google/gemma-4-26b-a4b-it` or `@cf/qwen/qwen3.8-27b`.
   - **Blocks:** New feeds entering Explore today, the `tagger` REST fold plan, and post-swap Workers AI cost projections (`pnpm cost:report`).
2. **In-app player release target: 1.0 or 1.1?** (And for v1 of the player: include a YouTube Shorts filter and/or chapter markers, or keep v1 to scrubber + seek + rate + background audio?)
   - **Blocks:** `03-scope.md` (the 1.0 release line), whether native iOS audio work and `items` media-column migrations gate the first App Store upload, and 1.0 App Store copy.
3. **Audio player implementation: custom `AVPlayer` TurboModule vs. `@rntp/player`** (and if considering `@rntp/player`: pay €999/yr, apply for the 6-month credit, or ask RNTP support whether a free solo app counts as "personal use"; if the player is 1.1, whether to re-check `react-native-video` v7 stability before starting).
   - **Blocks:** The player technical plan, `PrivacyInfo.xcprivacy` / native Xcode 26 build verification, and recurring app costs.
4. **Video playback UX: foreground modal/screen on tap vs. inline in the card list** (inline embeds require meeting YouTube's 200×200 minimum and autoplay-visibility RMF rules).
   - **Blocks:** The player UI plan and YouTube Developer Policy compliance.
5. **Podcast playback position storage: synced across devices (`playback_state` table) vs. device-only (MMKV).**
   - **Blocks:** Player database schema/migration, `set_playback_position` RPC, `merge_guest` update + `packages/server/test/db/guest.test.ts` coverage, and account delete cascade.
6. **Post-1.0 feature order** — Confirm priority among the player (H2), Feeeed-style interest onboarding (H3), and Reeder-style keyword/media filters (H5), and confirm keeping AI summaries out (H4).
   - **Blocks:** Post-1.0 phases in `03-scope.md` and which PostHog funnel events to prioritize at launch.
7. **App Store pricing copy** — Confirm highlighting "no account, no feed limit, free full text, offline saves" without promising "free forever" (keeping H6 open if costs grow).
   - **Blocks:** App Store listing copy in the 1.0 launch checklist.
8. **`apps/mobile` TypeScript version: `5.9.3` (matching root and [01-goal.md](01-goal.md)) vs. `^6.0.3` (in `apps/mobile/package.json`).**
   - **Blocks:** Keeping [01-goal.md](01-goal.md) and workspace tooling in sync before release.
