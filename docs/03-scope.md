# Scope

Every core reader flow in [01-goal.md](01-goal.md) is already built in code. The phases below cover the remaining work to ship iOS 1.0 to the App Store, followed by post-1.0 releases informed by [02-research.md](02-research.md).

## Phase 1: Tagger Reliability & Classifier Fold
Delivers: New feeds reliably pass safety review and topic classification into Explore without a separate Cloudflare Worker to deploy or maintain.

- [x] **Production tagger check & model update**: Verify whether the current Workers AI topic model still serves in production; if deprecated or failing, switch to a supported model and verify per-feed cost with `pnpm cost:report`.
  - Depends on: none (independent of Phase 2)
  - Size: S
  - First release: yes
- [x] **Fold classifier into tagger**: Call Workers AI directly over its REST API from the `tagger` Edge Function, replace `CLASSIFY_KEY` with Cloudflare account and API token secrets, and remove `workers/classify`.
  - Depends on: Production tagger check & model update
  - Size: M
  - First release: yes

## Phase 2: 1.0 Surface Cuts, Private Feeds & Reader Reliability
Delivers: A simpler, account-minimal iOS 1.0 build with no dead topic code, private feeds that only their owner can read, and reliable in-app Reader loading across tricky sites.

- [x] **Simplify profiles to private preferred name & photo**: Remove public `@username`s, `username_available`, the reserved-name list, and the post-signup `SetProfile` gate; keep accounts (`auth.users` + `merge_guest`) for cross-device and reinstall sync, and replace the profile flow with optional private Settings for a profile photo and preferred name ("what Better RSS calls you") paired with the account email in the Profile header.
  - Depends on: none
  - Size: M
  - First release: yes
- [x] **Cut unused topic states**: Remove the unused `crowd` topic source and `merged` topic status while keeping `rejected` for operator moderation.
  - Depends on: none
  - Size: S
  - First release: yes
- [x] **Align mobile TypeScript version**: Align the mobile TypeScript version with the workspace.
  - Depends on: none (independent)
  - Size: S
  - First release: yes
- [x] **Investigate & fix in-app Reader loading failures**: Diagnose why sites such as Marginal Revolution and Y Combinator fail to load properly in the in-app Reader view (checking feed HTML vs. Defuddle extraction, `reader-source` selection, `site_rules`, and WebView rendering) and fix the underlying extraction or routing behavior.
  - Depends on: none (independent)
  - Size: M
  - First release: yes
- [x] **Refuse private feed URLs for now**: Detect URLs that look like they contain credentials and refuse to add or import them until private feeds ship, because every feed URL and its items are publicly readable today.
  - Depends on: none (independent)
  - Size: S
  - First release: yes
- [x] **Private feeds**: Let users follow feeds with a secret URL, such as paid newsletters and podcasts, that only they can read and that never reach Explore, other users' search, or the classifier. Repair the cross-user security tests first, then build the [private feeds design](06-phase-2-plan.md), including guest merge, account deletion, and an "Add as private" option.
  - Depends on: Refuse private feed URLs for now
  - Size: L
  - First release: yes

## Phase 3: In-App Podcast Player
Delivers: Users can open a podcast's episode list and listen in the background with lock-screen controls and synced resume position.

- [x] **Podcast media catalog & durations**: Persist audio/video enclosure URLs and MIME types on items (backfilling existing episodes on refresh) and parse `itunes:duration` into item durations.
  - Depends on: none
  - Size: M
  - First release: yes
- [x] **Synced podcast playback state**: Store per-user episode playback positions that can move forward or backward for re-listening, synced across devices, merged on guest sign-up, and deleted with the account.
  - Depends on: Podcast media catalog & durations
  - Size: S
  - First release: yes
- [x] **Background iOS audio playback**: Stream podcast audio in the background with play/pause, scrubbing, seek, playback speed, lock-screen Now Playing metadata, remote commands, and interruption/route-change handling. The checks that need a real iPhone moved to the Phase 5 UX audit.
  - Depends on: Podcast media catalog & durations, Synced podcast playback state
  - Size: L
  - First release: yes
- [x] **Podcast view & player controls**: Show a podcast's episodes with durations and play buttons inside the feed screen, alongside persistent in-app playback controls. The checks that need a real iPhone moved to the Phase 5 UX audit.
  - Depends on: Background iOS audio playback
  - Size: M
  - First release: yes

## Phase 4: In-App Video Player & Shorts Filter
Delivers: Users can watch YouTube items inside the app in the foreground with Shorts hidden by default, instead of leaving to the browser.

- [x] **YouTube Shorts filter**: Exclude YouTube Shorts from timelines by default using worker-fetched video durations, with a user preference to show them.
  - Depends on: none (independent)
  - Size: S
  - First release: yes
- [x] **Foreground in-app video player**: Open YouTube items on tap in a foreground in-app player that pauses on blur and app background to comply with YouTube policies.
  - Depends on: none
  - Size: M
  - First release: yes

## Phase 5: UX Audit, Design System Overhaul & 1.0 Release Readiness
Delivers: A cohesive, Figma-backed design system implemented screen by screen while preserving Apple Books-style reading controls, verified and archived for App Store submission.

- [ ] **Design system & screen-by-screen UX audit**: Audit the existing design system, tokens, and every 1.0 screen (including podcast and video views) against the [01-goal.md](01-goal.md) polish bar, producing structured findings to guide the Figma redesign. Run the podcast player's on-device checks from [08-podcast-player-plan.md](08-podcast-player-plan.md) (Success State) on a real iPhone: the lock-screen Now Playing card and its controls, Control Center, pausing when AirPods are removed, pausing for an incoming call and resuming after it, and the speed shown on the lock screen. Then tick the three open player boxes there.
  - Depends on: Simplify profiles to private preferred name & photo, Private feeds, Podcast view & player controls, Foreground in-app video player
  - Size: M
  - First release: yes
- [ ] **Figma redesign & design system spec** *(user)*: Recreate the design system and screens in Figma from the audit findings and hand back mockups and tokens for implementation.
  - Depends on: Design system & screen-by-screen UX audit
  - Size: L
  - First release: yes
- [ ] **Granular design system & screen implementation**: Implement the Figma design system and screen-by-screen updates incrementally, preserving the Apple Books-style appearance settings (themes, light/dark/system, font size, font family, bold text, spacing, margins, and justification).
  - Depends on: Figma redesign & design system spec
  - Size: L
  - First release: yes
- [ ] **iOS 26 archive & privacy manifest check**: Confirm `PrivacyInfo.xcprivacy` covers required-reason APIs across MMKV, PostHog, Supabase, and the native audio player, and verify the 1.0 iOS app archives cleanly on Xcode 26 with all five [01-goal.md](01-goal.md) success flows plus in-app podcast and video playback passing.
  - Depends on: Align mobile TypeScript version, Investigate & fix in-app Reader loading failures, Private feeds, Background iOS audio playback, Foreground in-app video player, Granular design system & screen implementation
  - Size: S
  - First release: yes

---
**First public release line**: The app meets First Release in [01-goal.md](01-goal.md) here. Every core flow—zero-signup guest launch with starter feeds, URL/search/Explore discovery, reverse-chronological timeline with left-off position, clean Reader with reliable extraction (including Marginal Revolution and Y Combinator), offline bookmarks and collections, tags, OPML import/export, private feeds visible only to their owner, account upgrade with guest merge, account deletion, in-app podcast playback with background audio and synced resume position, and foreground YouTube video playback with Shorts filtered by default—is live; all 1.0 cuts, the tagger REST fold, and the post-audit Figma design system overhaul are complete; and the iOS build passes Apple's Xcode 26, privacy manifest, and Guidelines 4.8 / 5.1.1(v) gates.
---

## Phase 6: Timeline & Discovery Refinements
Delivers: Users can slice their timeline by keyword or media type, personalize their first feed by topic, and jump between podcast chapters.

- [ ] **Timeline keyword & media-type filters**: Filter the chronological timeline by keyword (including mute words) or media type alongside user tag chips.
  - Depends on: none (independent)
  - Size: M
  - First release: no
- [ ] **Interest-based first-run onboarding**: Let new guests pick or type topics on first launch to seed their initial feed from Explore topics (revisit against 1.0 PostHog first-session follow rates before building).
  - Depends on: none (independent)
  - Size: M
  - First release: no
- [ ] **Podcast chapter markers**: Parse and display RSS / Podcasting 2.0 chapter markers on the podcast scrubber.
  - Depends on: Podcast view & player controls
  - Size: S
  - First release: no

## Phase 7: Platform Expansion
Delivers: Existing users can read and sync their Better RSS library on Android and the web.

- [ ] **Android app**: Bring the React Native app to Android against the existing Supabase backend, including platform-native browser, device, and background audio support.
  - Depends on: iOS 26 archive & privacy manifest check (independent of Web app)
  - Size: L
  - First release: no
- [ ] **Web app**: Authenticated web reader for timeline, Explore, Reader, and Library sharing the existing Supabase backend and core logic.
  - Depends on: iOS 26 archive & privacy manifest check (independent of Android app)
  - Size: L
  - First release: no
