# Phase 4 Plan: In-App Video Player & Shorts Filter

Implements Phase 4 of [03-scope.md](03-scope.md) against [01-goal.md](01-goal.md) and [02-research.md](02-research.md):

1. **YouTube Shorts filter**: hide Shorts from the timeline and feed pages by default, with a synced "Show YouTube Shorts" preference.
2. **Foreground in-app video player**: tapping a YouTube card opens a `Video` screen that plays the YouTube iframe embed inside the app. It pauses when the screen loses focus or the app leaves the foreground, and it never plays in the background or picture-in-picture.

Database changes go into one forward migration, `supabase/migrations/20270101000001_video_player.sql`, on top of the Phase 3 migration. Production is migrated forward, not reset ([08-podcast-player-plan.md](08-podcast-player-plan.md)). The migration is safe to re-run. The Phase 4 work itself changes no Edge Function, but the refactor commits that followed it on this branch change server code bundled into `api` and `worker` (see Changes Made While Building). So the deploy order is `db push`, then `supabase functions deploy api worker`, then the app build that passes `p_shorts`. The migration doesn't depend on the new functions, so the first two steps may swap. After deploy, a `worker/refresh` call should return a `claimed` count and a non-null `durations`.

One change from the scope's wording: the scope says "using worker-fetched video durations". The plan uses the feed's own `/shorts/` link as the main signal, and durations only as a backup. See Approach §1 for why.

---

## Approach and Why

### 1. Shorts filter: a SQL rule on the link first, then the duration, applied inside the card RPCs

What the code does today:

- YouTube feeds are labelled `video` when their URL is `youtube.com/feeds/videos.xml` (`server/src/normalize.ts:141`).
- Each item's `url` is the feed's `<link rel="alternate">`, resolved with `absoluteUrl` and not otherwise rewritten (`server/src/normalize.ts:185`, `:194`).
- The worker fills `items.duration_s` from the YouTube Data API for video items first seen in the last 7 days, when `YOUTUBE_API_KEY` is set (`supabase/functions/worker/index.ts:71`, `server/src/durations.ts`, `videos_missing_duration` at `20261229000003_functions.sql:1042`). A video the API doesn't return, and a live stream (`P0D`), are stored as `0`.
- `youtubeVideoId` already handles `/shorts/<id>` paths (`server/src/durations.ts:24`).

What a real feed says. Checked 2027-01-01 against `https://www.youtube.com/feeds/videos.xml?channel_id=UCBJycsmduvYEL83R_U4JriQ`: Shorts are linked as `https://www.youtube.com/shorts/<id>`, and regular videos as `https://www.youtube.com/watch?v=<id>`. So the link tells us which items are Shorts as soon as they're ingested, before the worker has a duration. This behaviour isn't documented, so it could change.

Why the duration can't be the only rule: since October 2024, Shorts can run up to 3 minutes. A cutoff at 60 s misses the longer Shorts. A cutoff at 180 s hides ordinary short videos such as trailers. A duration is also missing for the first minute after ingest, for anything older than the 7-day backfill window, and entirely when `YOUTUBE_API_KEY` is unset.

The rule, as one SQL function:

- **`public.is_youtube_short(url, duration_s)`** is true when the link is a `youtube.com/shorts/` URL, or when the link is a `youtube.com/watch` URL and the duration is 1–60 s.
- The duration branch is the backup in case YouTube stops emitting `/shorts/` links. It never matches `0` (unknown or live) or `null`, and it never matches podcast episodes, whose links aren't YouTube URLs.
- The function returns `false`, never `null`, for missing values. A `null` would make `not is_youtube_short(...)` drop the row.

Where it applies:

- **`get_timeline`** and **`get_feed_items`** gain `p_shorts boolean default false`. When it's false, they skip Shorts inside the per-feed scan, before the `limit`, so every page stays full and the `(sort_at, id)` cursor keeps working.
- **`get_saved`** is unchanged. Something the user saved always shows.
- The client passes the flag rather than having the RPC read `preferences`. Preferences are pushed 1 s after a change (`apps/mobile/src/lib/prefs.ts:8`), so an RPC that read them would often refetch with the old value. Passing the flag also puts it in the query key. Turning Shorts on or off then switches between two cached timelines at once.
- The default of `false` means older TestFlight builds, which don't send `p_shorts`, also hide Shorts. Because the new argument changes the signature, both functions are dropped and recreated, and their grants are restated, as the Phase 3 migration did (`20261231000001_podcast_player.sql:62`, `:428`).

The preference:

- It's stored as **`preferences.show_shorts boolean not null default false`**, next to `tag_chips`, so it follows the user across devices like the other display settings.
- `merge_guest` copies the preferences column by column (`20261231000001_podcast_player.sql:331`), so it's redefined to carry `show_shorts`. The redefinition copies the Phase 3 body verbatim with one column added to the insert and one to the select.
- On mobile, `Prefs.show_shorts` is read, written, and pulled like `tag_chips` (`apps/mobile/src/lib/prefs.ts`). A **Show YouTube Shorts** switch sits under **Tag chips** in Profile (`apps/mobile/src/screens/ProfileScreen.tsx:101`).

The left-off marker needs nothing. `markerIndex` places it by `(sort_at, id)` (`apps/mobile/src/data/position.ts:63`), so a hidden item that was once the top item doesn't break it.

### 2. Video player: a `Video` screen around the YouTube IFrame Player API in the existing WebView

This follows [02-research.md](02-research.md) item 4 and §3.2: foreground only, opened on tap, not inline in the list, built on `react-native-webview` (already installed, 14.0.1), with no new npm package, Pod, or privacy-manifest surface.

**Identity (YouTube Required Minimum Functionality, read 2027-01-01).**

- Embedded players "must provide identification through the `HTTP Referer` request header". In a WebView that header is empty by default.
- On Apple platforms the Referer is `https://` plus the bundle ID, lowercased.
- The screen loads its own HTML with `source={{ html, baseUrl: 'https://com.masonomara.betterrss' }}`. The WebView document then has that origin, and the embed iframe sends it as the Referer.
- The same origin is passed as the player's `origin` parameter, which the player-parameters page says to always set.

**Other RMF rules the screen follows:**

- The player is at least 200 × 200. Full width at 16:9 on the smallest supported iPhone (320 pt) is 180 pt tall, so the frame is `max(width × 9/16, 200)` tall.
- Nothing is drawn over the player.
- Autoplay starts only once the player is fully on screen. It's at the top of the screen and there's one player, so the page can set `autoplay: 1`.

**What "foreground only" means in code:**

- **Pause on blur**: the cleanup of `useFocusEffect` calls `pauseVideo()` through `injectJavaScript`. This covers pushing a sheet (Save To) and going back.
- **Pause on background**: an `AppState` listener pauses on any state other than `active`. That covers the Home gesture, locking, the app switcher, Control Center, and an incoming call.
  - This matters more here than in a plain app, because Phase 3 added `UIBackgroundModes: audio` (`apps/mobile/ios/BetterRSS/Info.plist`). With it, WebKit media can keep playing after the app leaves the screen.
- **No picture-in-picture**: `allowsPictureInPictureMediaPlayback={false}`, because PiP keeps playing outside the app.
- **One sound at a time**: when the video reports `playing`, the screen calls a new `pauseAudio()` in `apps/mobile/src/lib/player.ts`, so a podcast pauses. The `Video` route doesn't get the pushed-screen mini player (`withPlayerBar`, `apps/mobile/src/navigation.tsx:78`). That way nobody can start the podcast from under a playing video.

**Inside the WebView:**

- JavaScript is on here, unlike the Reader, because the player page is our own HTML.
- Only three things may load: our page, frames inside it (the embed), and `https://www.youtube.com/embed/…`.
- Any other top-frame navigation, such as the YouTube logo or the "Watch on YouTube" link, is cancelled and opened with `openInApp` instead. `setSupportMultipleWindows={false}` sends `window.open` through the same check.
- The page posts three messages through `window.ReactNativeWebView.postMessage`: `{type:'state', state}`, `{type:'error', code}`, and `{type:'ready'}`. A pure `parseVideoMessage` turns them into `playing | paused | ended | error | ready`, or `null` for anything else.

**Opening the screen:**

- `openTarget` gains `'video'` for a `video` card whose URL yields a YouTube ID (`apps/mobile/src/data/open-item.ts:8`).
- `useOpenItem` calls `rememberCard(card)` and navigates to `Video { itemId }`, so the screen has the card at once through `useItemCard` (`apps/mobile/src/data/saved-card.ts:11`).
- The same path covers the timeline, feed pages, Topic, and Saved, because all of them render `CardRow`.
- Long-press **Open in browser** stays as the way out (`CardMenu`).

**The screen** (Experience Principles in [01-goal.md](01-goal.md): 44 pt targets, no helper text, VoiceOver labels):

- The 16:9 player at the top, on black.
- Under it: the `MetaLine` (feed title and age), the title (Title 3, no line limit), and `CardControls` (save and like).
- The header has a Share button, the same as the Reader's (`apps/mobile/src/screens/ReaderScreen.tsx:83`).
- **Failure**: an `onError` code (`2`, `5`, `100`, `101`, `150`, `153`), or the WebView failing to load (offline), replaces the player with "This video can't play here." and an **Open in YouTube** button (`openInApp(card.url)`). It's the same pattern as the Reader's "Couldn't load article".

**Analytics**: `video_play` (once per screen) and `video_error { code }`. Neither carries a URL or video ID. This follows the Phase 3 rule that media URLs never reach analytics.

**Android**: the full Android app is Phase 7. `react-native-webview` runs on Android, and `baseUrl` also sets the Referer there, so the screen should work. It isn't tested on Android in this phase.

---

## Alternatives Rejected

- **Duration-only Shorts rule (the scope's wording)**: it either misses 61–180 s Shorts or hides every regular video under 3 minutes, and it does nothing until the worker runs or when the API key is missing. The `/shorts/` link is free, exact today, and present when the item is ingested.
- **Filtering Shorts on the client**: pages would come back short, or empty when a page is all Shorts, and the app would download items only to throw them away.
- **Reading `preferences` inside `get_timeline`**: it races the 1 s debounced push, needs a fallback when a guest has no row, and hides the flag from the query key.
- **A stored `items.is_short` column**: more schema, a backfill, and it would still have to be recomputed when `record_durations` runs. A function computed at read time costs one regex per scanned row.
- **Switching channel feeds to YouTube's long-form-only playlist (`UULF…`)**: this changes the feed's URL and identity in the shared catalog and breaks existing follows, and the playlist prefix is undocumented.
- **Asking YouTube per video (HEAD `/shorts/<id>`)**: an extra fetch per video, consent redirects in the EU, and rate-limit exposure for a signal the feed already gives us.
- **Keeping the preference only on the device (MMKV)**: `tag_chips`, the closest setting, is synced. A Shorts choice that differs between a user's phones would look like a bug.
- **`react-native-youtube-iframe`**: no release since 2023 ([02-research.md](02-research.md)), and it wraps the same WebView.
- **Loading `youtube.com/embed/<id>` directly as the top frame with a `Referer` header**: the header only goes on the first request, and there's no page of ours to hold the pause bridge. This is kept as the fallback if YouTube rejects the `baseUrl` identity (see Risks).
- **Playing inline in the card list**: RMF size and visibility rules, scroll jank, and audio that escapes the screen ([02-research.md](02-research.md) §3.2).
- **Playing the stream in `AVPlayer`**: extracting stream URLs breaks YouTube's terms.
- **Remembering where a video was left off**: not in scope. The podcast `playback_state` stays audio-only.

---

## Files to Change

| File | Change | Why |
| --- | --- | --- |
| `supabase/migrations/20270101000001_video_player.sql` | new | `is_youtube_short`; `p_shorts` on `get_timeline` and `get_feed_items` with restated grants; `preferences.show_shorts`; `merge_guest` copies it |
| `server/src/database.types.ts`, `apps/mobile/src/lib/database.types.ts` | generated | `pnpm db:types` |
| `apps/mobile/src/lib/prefs-model.ts` | change | `show_shorts` in `Prefs`, `DEFAULT_PREFS`, `PrefsRow`, `asPrefs` |
| `apps/mobile/src/lib/prefs.ts` | change | Read, write, and pull `show_shorts` |
| `apps/mobile/src/data/timeline.ts` | change | Pass `p_shorts`, and add it to the query key |
| `apps/mobile/src/data/feed-page.ts` | change | Same for `get_feed_items` |
| `apps/mobile/src/screens/ProfileScreen.tsx` | change | **Show YouTube Shorts** switch |
| `apps/mobile/src/lib/youtube.ts` | new | Pure: `youtubeVideoId`, `EMBED_ORIGIN`, `videoHtml`, `parseVideoMessage`, `PLAYER_ERRORS` |
| `apps/mobile/src/lib/player.ts` | change | `pauseAudio()` |
| `apps/mobile/src/screens/VideoScreen.tsx` | new | Player, pause rules, details, failure state |
| `apps/mobile/src/navigation.tsx` | change | `Video: { itemId }` route, without the mini player |
| `apps/mobile/src/lib/analytics.ts` | change | `video_play`, `video_error` |
| `apps/mobile/src/data/open-item.ts` | change | `'video'` target; remember the card and navigate |
| `apps/mobile/src/components/VideoRow.tsx` | change | Hint "Plays video" |
| `apps/mobile/src/components/ItemRow.tsx` | change | `hints` and icon cover the new `'video'` target (type only) |
| Tests | change/new | `server/test/{timeline,feed-page,rls,prefs,guest}.test.ts`, `apps/mobile/test/youtube.test.ts` |

---

## Code Snippets for Non-Obvious Parts

### 1. The Shorts rule (`20270101000001_video_player.sql`)

```sql
-- A Short: YouTube links it as /shorts/<id>. Backup for a /watch link: a known length of 1–60 s.
-- Never null, so `not is_youtube_short(...)` never drops a row by accident.
create or replace function public.is_youtube_short(p_url text, p_duration_s integer)
 returns boolean
 language sql
 immutable
 set search_path = ''
as $$
  select coalesce(p_url, '') ~ '^https://(www\.|m\.)?youtube\.com/shorts/'
      or (coalesce(p_url, '') ~ '^https://(www\.|m\.)?youtube\.com/watch'
          and coalesce(p_duration_s between 1 and 60, false));
$$;
```

### 2. Filtering before the limit (`get_timeline`; `get_feed_items` gets the same `and` line)

```sql
drop function if exists public.get_timeline(timestamptz, bigint, integer, uuid);
create function public.get_timeline(p_before_sort_at timestamptz default null, p_before_id bigint default null,
                                    p_limit integer default 50, p_tag_id uuid default null,
                                    p_shorts boolean default false)
 -- returns table(...) and the mine/sources CTEs are unchanged from 20261231000001
  ...
  ), page as (
    select i.id, i.sort_at
    from sources s
    cross join lateral (
      select it.id, it.sort_at from public.items it
      where it.feed_id = s.feed_id
        and (p_shorts or not public.is_youtube_short(it.url, it.duration_s))
        and (p_before_sort_at is null or (it.sort_at, it.id) < (p_before_sort_at, p_before_id))
      order by it.sort_at desc, it.id desc
      limit least(p_limit, 100)
    ) i
  ...

-- Grants restated for the new signatures. is_youtube_short needs execute for the invoker-rights get_feed_items.
revoke all on function public.get_timeline(timestamptz, bigint, integer, uuid, boolean),
  public.get_feed_items(uuid, timestamptz, bigint, integer, boolean),
  public.is_youtube_short(text, integer) from public, anon, authenticated;
grant execute on function public.get_timeline(timestamptz, bigint, integer, uuid, boolean) to anon, authenticated, service_role;
grant execute on function public.get_feed_items(uuid, timestamptz, bigint, integer, boolean),
  public.is_youtube_short(text, integer) to authenticated, service_role;
```

### 3. Passing the flag (`apps/mobile/src/data/timeline.ts`)

```ts
export function useTimeline(tagId: string | null = null) {
  const shorts = usePrefs().show_shorts;
  return useInfiniteQuery<ItemCard[], Error, InfiniteData<ItemCard[], Cursor>, ['timeline', string, boolean], Cursor>({
    queryKey: ['timeline', tagId ?? 'all', shorts],
    queryFn: ({ pageParam }) => fetchPage(pageParam, tagId, shorts),
    // ...unchanged
  });
}
```

Existing invalidations use the `['timeline']` prefix (`mutations.ts:129`, `opml.ts:68`, `feed-links.ts:19`), so they still cover both variants.

### 4. The player page (`apps/mobile/src/lib/youtube.ts`)

```ts
export const EMBED_ORIGIN = 'https://com.masonomara.betterrss'; // https:// + bundle ID, lowercased (YouTube RMF)
const VIDEO_ID = /^[\w-]{11}$/;

export function youtubeVideoId(url: string | null): string | null {
  // Same hosts and paths as server/src/durations.ts, plus an 11-character ID check,
  // so only a safe ID is ever placed in videoHtml.
}

export function videoHtml(videoId: string): string {
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000}#player{position:fixed;inset:0;width:100%;height:100%}</style>
</head><body><div id="player"></div><script>
  var send = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  var player;
  function onYouTubeIframeAPIReady() {
    player = new YT.Player('player', {
      videoId: ${JSON.stringify(videoId)},
      playerVars: { autoplay: 1, playsinline: 1, origin: ${JSON.stringify(EMBED_ORIGIN)} },
      events: {
        onReady: function () { send({ type: 'ready' }); },
        onStateChange: function (e) { send({ type: 'state', state: e.data }); },
        onError: function (e) { send({ type: 'error', code: e.data }); }
      }
    });
  }
  window.pauseVideo = function () { if (player && player.pauseVideo) player.pauseVideo(); };
</script><script src="https://www.youtube.com/iframe_api"></script></body></html>`;
}

export type VideoEvent = { type: 'ready' | 'playing' | 'paused' | 'ended' } | { type: 'error'; code: number };

export function parseVideoMessage(data: string): VideoEvent | null {
  // JSON.parse in try/catch; state 1 → playing, 2 → paused, 0 → ended; error needs a numeric code; anything else → null.
}
```

### 5. Pause rules (`apps/mobile/src/screens/VideoScreen.tsx`, excerpt)

```tsx
const web = useRef<WebView>(null);
const pause = useCallback(() => web.current?.injectJavaScript('window.pauseVideo && window.pauseVideo(); true;'), []);

// Blur: a sheet over the screen, or going back.
useFocusEffect(useCallback(() => pause, [pause]));

// Background, lock, app switcher, Control Center, calls. UIBackgroundModes=audio would otherwise let it play on.
useEffect(() => {
  const sub = AppState.addEventListener('change', (next) => {
    if (next !== 'active') pause();
  });
  return () => sub.remove();
}, [pause]);

<WebView
  ref={web}
  source={{ html: videoHtml(videoId), baseUrl: EMBED_ORIGIN }}
  originWhitelist={['https://*']}
  javaScriptEnabled
  allowsInlineMediaPlayback
  mediaPlaybackRequiresUserAction={false}
  allowsFullscreenVideo
  allowsPictureInPictureMediaPlayback={false}
  setSupportMultipleWindows={false}
  allowsLinkPreview={false}
  onShouldStartLoadWithRequest={(r) => {
    if (!r.isTopFrame || r.url.startsWith(EMBED_ORIGIN) || r.url.startsWith('https://www.youtube.com/embed/')) return true;
    openInApp(r.url);
    return false;
  }}
  onMessage={(e) => {
    const event = parseVideoMessage(e.nativeEvent.data);
    if (event?.type === 'playing') { pauseAudio(); trackPlayOnce(); }
    if (event?.type === 'error') fail(event.code);
  }}
  onError={() => fail(null)}
/>
```

### 6. Opening a video (`apps/mobile/src/data/open-item.ts`)

```ts
export type OpenTarget = 'reader' | 'video' | 'browser' | null;

export function openTarget(card: Pick<ItemCard, 'feed_kind' | 'reader_ready' | 'url'>): OpenTarget {
  if (card.feed_kind === 'article' && (card.reader_ready || card.url)) return 'reader';
  if (card.feed_kind === 'video' && youtubeVideoId(card.url)) return 'video';
  return card.url ? 'browser' : null;
}
// useOpenItem: target === 'video' → rememberCard(card); navigation.navigate('Video', { itemId: card.id });
```

---

## Verification

### Automated checks

- `pnpm typecheck` (server `tsc`, mobile `tsc --noEmit`, `deno check` on Edge Functions)
- `pnpm test` (all `server/test/**/*.test.ts` and `apps/mobile/test/**/*.test.ts`)
- `supabase db reset && pnpm db:types` after each schema card, then `pnpm typecheck`

New and updated tests:

- `server/test/timeline.test.ts`:
  - a feed with a `/shorts/` item, a `/watch` item at 45 s, a `/watch` item at 240 s, a `/watch` item with `null` and `0` durations, and a non-YouTube item at 30 s
  - by default, `get_timeline` returns everything except the first two
  - with `p_shorts => true`, it returns all of them
  - a page of 2 still returns 2 non-Shorts when Shorts sit between them, so the filter runs before the limit
  - a tag timeline filters too
- `server/test/feed-page.test.ts`: `get_feed_items` applies the same default and `p_shorts => true`.
- `server/test/rls.test.ts`: `is_youtube_short` joins the authenticated function allowlist. `get_timeline` is still the only anon function besides `get_reader`.
- `server/test/prefs.test.ts`: `show_shorts` defaults to false, can be updated by its owner, and isn't readable by others.
- `server/test/guest.test.ts`: a guest's `show_shorts = true` moves to an account that has no preferences row, and an account's own row is kept.
- `apps/mobile/test/youtube.test.ts` (new):
  - `youtubeVideoId` handles `watch?v=`, `/shorts/`, `youtu.be/`, and `m.`; it rejects other hosts, bad IDs (`<script>`, 10 or 12 characters), and `null`
  - `videoHtml` embeds the ID and `EMBED_ORIGIN`
  - `parseVideoMessage` maps states 1, 2, and 0, requires a numeric code for errors, and ignores junk, unknown types, and non-JSON
  - `openTarget`'s new branch is one line over `youtubeVideoId`. It isn't tested directly, because `open-item.ts` imports React Navigation and PostHog, which `node --test` can't load.

### Success State (from `01-goal.md`, plus Phase 4)

- [x] On a fresh install, the Feed tab shows starter items with no sign-up, and a new anonymous user appears in `auth.users`.
- [x] Pasting `https://www.theverge.com` in Explore shows a preview card. Tapping Follow adds a row to `follows`, and the feed's items appear in the Feed tab after a pull to refresh.
- [x] Signing in as a guest with follows to an existing account merges the follows into that account, and `private.merge_tokens` holds no token for the guest.
- [x] Following `https://www.youtube.com/@mkbhd` (the channel used above, which posts Shorts) shows its regular videos in the Feed tab and on its feed page, and none of its Shorts. `select count(*) from items where url like 'https://www.youtube.com/shorts/%' and feed_id = '<id>'` is above 0.
- [x] Turning on Profile → **Show YouTube Shorts** shows the Shorts at once, and writes `show_shorts = true` to `preferences`. A second device signed into the same account shows them after relaunch. Turning it off hides them again.
- [x] Tapping a YouTube card opens the Video screen, and the video starts playing inside the app with sound. The browser never opens.
- [x] While a video plays, pressing Home, locking the phone, opening the app switcher, or opening Save To pauses it. Returning shows it paused. Going back stops it. Picture-in-picture isn't offered.
- [x] With a podcast playing, opening a video and starting it pauses the podcast. The Video screen shows no mini player.
- [x] A video that can't be embedded (error 101/150), and any video while offline, shows "This video can't play here." with **Open in YouTube**, which opens the video in the in-app browser.
- [x] Tapping the YouTube logo or title inside the player opens the in-app browser, and the player screen stays where it was.

Real-iPhone checks (the simulator can't test the silent switch, the lock-screen card, or rotation). Run them with the Phase 5 UX audit, like Phase 3's:

- [ ] With the silent switch on, the video still has sound.
- [ ] After a video pauses on lock, the lock screen doesn't offer a Now Playing card that can resume it (see Risks).
- [ ] Full screen plays in landscape even though iPhone is portrait-only (`Info.plist`).
- [ ] After watching a video, a podcast still plays in the background with lock-screen controls.

---

## Risks

- **YouTube stops linking Shorts as `/shorts/`**: the duration backup still catches Shorts up to 60 s once the worker fills them in. Longer Shorts would show. The timeline test fixes the link format, so a change shows up as a product bug, not a test failure. Recheck with the curl above during the Phase 5 audit.
- **`YOUTUBE_API_KEY` unset in production**: the link rule still works, but the backup never fires. Check that the worker's response has a non-null `durations` after deploy (`supabase/functions/worker/index.ts:74`).
- **Duration backup false positives**: a regular `/watch` video of 60 s or less is hidden by default. These are rare on channels people follow for long-form video. The switch brings them back.
- **Shorts-only channels**: the feed page looks empty with Shorts hidden, and today's empty-state text says "No articles yet." Leave this for the Phase 5 screen audit rather than adding a special case here.
- **Referer identity rejected (player error 153)**: if `baseUrl` doesn't satisfy YouTube, switch to loading `https://www.youtube.com/embed/<id>?playsinline=1&autoplay=1&enablejsapi=1&origin=…` as the top frame, with `source.headers.Referer = EMBED_ORIGIN`, and pause with injected `document.querySelector('video')?.pause()`. Simulator check first: a played video proves the identity works.
- **Lock-screen resume**: WebKit may publish its own Now Playing entry. If a paused video can be resumed from the lock screen while the app is in the background, that breaks YouTube's background rule. The fallback: on background, record `getCurrentTime()`, then `stopVideo()`, then reload with `start=<t>` when the app becomes active. Verify on a real iPhone.
- **Shared audio session**: WebKit and `NativeAudio` share the app's `AVAudioSession`. If the video leaves it in a category that mixes or doesn't allow background audio, the next podcast might not keep playing when locked. `NativeAudio` sets the category on first `play`. If the device check fails, set it on every `play`.
- **Portrait-only full screen**: if the native full-screen player doesn't rotate, allow landscape only while a video is full screen, through `supportedInterfaceOrientationsFor` in `AppDelegate.swift`. Don't open up orientation for the whole app.
- **Privacy**: no video IDs or URLs in analytics or crash events. The embed sets YouTube cookies inside the WebView's default data store. App Store privacy labels already cover third-party content loaded in web views. The Phase 5 privacy manifest check should confirm the WebView adds no required-reason API.

---

## Changes Made While Building

Found during the Phase 4 simulator checks (2027-01-01) and folded into the code:

- **Lock-screen play resumed the video.** WebKit publishes its own Now Playing entry. A remote play command sent while locked (the simulator MediaRemote tool) resumed about 6 s of video in the background. The screen now pauses any `playing` message that arrives while the app isn't active or the screen isn't focused. In the `mediaremoted` log, the same command is paused again 258 ms later. The real-iPhone lock-screen check below still stands.
- **New-window links.** `setSupportMultipleWindows` only applies on Android. On iOS, the YouTube logo opens a new window, so the screen handles `onOpenWindow`. Both link paths pause the video before opening the in-app browser, because that browser covers the screen without blurring it.
- **Offline.** The page's `iframe_api` script has an `onerror` that posts `{type:'unavailable'}`. Offline, the WebView's own `onError` never fires, because our page is local HTML. `parseVideoMessage` maps it to an `unavailable` event, which shows the failure state and sends `video_error { code: null }`.
- **Long-press Open in browser** was only offered for articles (`card-actions.ts`). Video cards now get it too, as their way out to YouTube.
- **WebView ref type.** `WebView`'s class type defaults its generic to `undefined`, which makes the props `never` once a `ref` is passed. The screen uses `WebView<object>`.
- **Topic** lists feeds, not item cards, so it has no video taps. Feed, feed page, and Saved were checked.

Refactor commits after the video work, outside the plan. They change server code in both Edge Functions, so they reach production only through the function redeploy above:

- **`safeFetch` blocks more addresses** (`4d04cdb`). `isPublicAddress` also rejects `::/96`, `fec0::/10`, 6to4 addresses that wrap a non-public IPv4 address, and IPv6 text with two `::`. Covered by `net.test.ts` and `safe-fetch.test.ts`.
- **`refreshBatch` claims its own feeds** (`54abd29`). The worker response gains a `claimed` count. A failed `claim_due_feeds` now throws, like the other three jobs; the worker's `fetch` catches any job's error, logs it, and answers `500` with the message, so the cron caller still sees the Postgres error. `refresh.ts` and `durations.ts` use `Map.groupBy`.
- **The duplicate-figcaption stripper is gone** (`dc41f01`). Reader extraction no longer removes a long `<figcaption>` that repeats the body text; the one known site has a feed site rule instead.
- **Job signatures and helper modules** were reshuffled (`479f316`, `71543b5`, `40f4523`, `f9a89ac`) with no behavior change.

---

## Phases & Task Cards

### Phase A: YouTube Shorts Filter
- [x] Task A.1 — Add `is_youtube_short` and `p_shorts` on `get_timeline` and `get_feed_items`
- [x] Task A.2 — Add `preferences.show_shorts` and carry it through `merge_guest`
- [x] Task A.3 — Regenerate DB types and sync `show_shorts` in mobile prefs
- [x] Task A.4 — Pass `p_shorts` from the timeline and feed page, and add the Profile switch

### Phase B: Foreground In-App Video Player
- [x] Task B.1 — Add pure YouTube helpers and `pauseAudio()`
- [x] Task B.2 — Add the `Video` screen with the embed and its pause rules
- [x] Task B.3 — Add the screen's details, Share, failure state, and analytics
- [x] Task B.4 — Open YouTube cards in the `Video` screen

---

## Task 10-video-player-plan.md · A.1
- Goal: Hide YouTube Shorts from `get_timeline` and `get_feed_items` unless the caller passes `p_shorts => true`.
- Files: `supabase/migrations/20270101000001_video_player.sql` (new), `server/test/timeline.test.ts` (test), `server/test/feed-page.test.ts` (test), `server/test/rls.test.ts` (test)
- Size: ~80 lines, mostly the two function bodies copied from `20261231000001_podcast_player.sql`, with 1 line of real change each
- Steps:
  1. Create the migration with a header comment naming this plan. Add `is_youtube_short` (snippet 1).
  2. Drop `get_timeline(timestamptz, bigint, integer, uuid)` and `get_feed_items(uuid, timestamptz, bigint, integer)`. Recreate them from the Phase 3 bodies, with `p_shorts boolean default false` last and the filter line (snippet 2).
  3. Restate the revokes and grants for the new signatures and for `is_youtube_short` (snippet 2).
  4. Tests: the cases under Verification for `timeline.test.ts` and `feed-page.test.ts`. Add `is_youtube_short` to the authenticated allowlist in `rls.test.ts`.
- Check: `pnpm test server/test/timeline.test.ts server/test/feed-page.test.ts server/test/rls.test.ts server/test/private-feeds.test.ts server/test/security.test.ts && supabase db reset`
- Done when: Shorts are missing by default and present with `p_shorts => true`, pages stay full, and the mobile app (still calling without `p_shorts`) typechecks unchanged.
- Out of scope: preferences, types, mobile. Don't push.

## Task 10-video-player-plan.md · A.2
- Goal: Store a synced `show_shorts` preference that survives guest sign-up.
- Files: `supabase/migrations/20270101000001_video_player.sql` (change), `server/test/prefs.test.ts` (test), `server/test/guest.test.ts` (test)
- Size: ~195 lines, almost all `merge_guest` copied verbatim; 3 lines of real change
- Steps:
  1. `alter table public.preferences add column if not exists show_shorts boolean not null default false;`
  2. Copy `merge_guest` from `20261231000001_podcast_player.sql:155–345` as `create or replace`. Add `show_shorts` to the preferences insert column list and to its select.
  3. Tests: the `prefs.test.ts` and `guest.test.ts` cases under Verification.
- Check: `pnpm test server/test/prefs.test.ts server/test/guest.test.ts server/test/rls.test.ts && supabase db reset`
- Done when: A guest's `show_shorts = true` reaches an account without preferences, and an account's own row is kept.
- Out of scope: mobile. Don't push.

## Task 10-video-player-plan.md · A.3
- Goal: Carry `show_shorts` in the generated types and in mobile prefs (no UI yet).
- Files: `server/src/database.types.ts` (generated), `apps/mobile/src/lib/database.types.ts` (generated), `apps/mobile/src/lib/prefs-model.ts` (change), `apps/mobile/src/lib/prefs.ts` (change)
- Size: ~10 hand-written lines, plus generated types
- Steps:
  1. `supabase db reset && pnpm db:types`.
  2. In `prefs-model.ts`, add `show_shorts: boolean` to `Prefs` and `PrefsRow`, `show_shorts: false` to `DEFAULT_PREFS`, and `show_shorts: row.show_shorts` to `asPrefs`. Add `'show_shorts'` to the `Omit<…>` in `readingStyle` and `ReadingPrefs` beside `'tag_chips'`.
  3. In `prefs.ts`, read `storage.getBoolean('show_shorts') ?? DEFAULT_PREFS.show_shorts`, write it, and add `show_shorts` to the `pullPrefs` select.
- Check: `pnpm typecheck && pnpm test`
- Done when: Typecheck passes, and `push()` upserts `show_shorts` with the other prefs.
- Out of scope: RPC arguments, UI. Don't push.

## Task 10-video-player-plan.md · A.4
- Goal: Hide Shorts in the Feed tab and on feed pages by default, with a Profile switch to show them.
- Files: `apps/mobile/src/data/timeline.ts` (change), `apps/mobile/src/data/feed-page.ts` (change), `apps/mobile/src/screens/ProfileScreen.tsx` (change), `docs/03-scope.md` (tick)
- Size: ~30 lines
- Steps:
  1. In `timeline.ts`, read `usePrefs().show_shorts`, pass `p_shorts` through `fetchPage`, and add it to the query key (snippet 3).
  2. Do the same in `useFeedItems`: key `['feed-items', feedId, shorts]`, with `p_shorts: shorts`.
  3. In `ProfileScreen.tsx`, add a second row to the Tag chips group: label "Show YouTube Shorts", a `Switch` with `accessibilityLabel="Show YouTube Shorts in the timeline"`, and `setPrefs({ show_shorts: value })`.
  4. Tick **YouTube Shorts filter** in `docs/03-scope.md`.
- Check: `pnpm typecheck && pnpm test`, then in the simulator against local Supabase (memory: simulator testing), follow `https://www.youtube.com/@mkbhd` and toggle the switch.
- Done when: The Shorts filter boxes in the Success State pass in the simulator.
- Out of scope: the video player. Don't push.

## Task 10-video-player-plan.md · B.1
- Goal: Add the pure pieces the video screen needs, and a way to pause the podcast without toggling it.
- Files: `apps/mobile/src/lib/youtube.ts` (new), `apps/mobile/src/lib/player.ts` (change), `apps/mobile/test/youtube.test.ts` (new test), `apps/mobile/test/player.test.ts` (test)
- Size: ~70 lines outside tests
- Steps:
  1. Write `youtube.ts` with `EMBED_ORIGIN`, `youtubeVideoId`, `videoHtml`, `parseVideoMessage`, and `PLAYER_ERRORS = [2, 5, 100, 101, 150, 153]` (snippet 4). Import nothing from `react-native`, so `node --test` can load it.
  2. In `player.ts`, export `pauseAudio()`: `if (state.status.playing) NativeAudio?.pause();`.
  3. Tests: the `youtube.test.ts` cases under Verification. Add a `player.test.ts` case that `pauseAudio` pauses a playing episode and does nothing when idle.
- Check: `pnpm test apps/mobile/test/youtube.test.ts apps/mobile/test/player.test.ts && pnpm typecheck`
- Done when: Tests pass, and no ID that fails the 11-character check can reach `videoHtml`.
- Out of scope: screens. Don't push.

## Task 10-video-player-plan.md · B.2
- Goal: Play a YouTube item in a foreground screen that pauses on blur and on leaving the foreground.
- Files: `apps/mobile/src/screens/VideoScreen.tsx` (new), `apps/mobile/src/navigation.tsx` (change)
- Size: ~90 lines
- Steps:
  1. In `VideoScreen.tsx`, load the card with `useItemCard(itemId)` and derive `videoId`. Show an `ActivityIndicator` while pending.
  2. Render the player frame (full width, `height = max(width × 9/16, 200)`, black) with the WebView props from snippet 5.
  3. Add the blur and `AppState` pause rules (snippet 5). On a `playing` message, call `pauseAudio()`.
  4. In `navigation.tsx`, add `Video: { itemId: number }` to `RootStackParams` and a `Stack.Screen` with `{ title: '', fullScreenGestureEnabled: true }`. In `withPlayerBar`, return the children without the bar for `Video`, as it already does for `Tabs`.
- Check: `pnpm typecheck`, then in the simulator navigate to `Video` for a YouTube item (from the CDP console until B.4), play it, press Home, and reopen.
- Done when: The video plays in the app, and Home, lock, Save To, and Back all leave it paused or stopped.
- Out of scope: details under the player, failure UI, taps from cards. Don't push.

## Task 10-video-player-plan.md · B.3
- Goal: Finish the screen: what's playing, Share, a clear failure state, and analytics.
- Files: `apps/mobile/src/screens/VideoScreen.tsx` (change), `apps/mobile/src/lib/analytics.ts` (change)
- Size: ~60 lines
- Steps:
  1. Under the player, add `MetaLine`, the title (`AppText role="title3"`), and `CardControls`.
  2. Add a header Share button, the same as `ReaderScreen`'s (`tapTarget`, `track('share', {})`).
  3. Add a `failed` state set by `PLAYER_ERRORS` messages and WebView `onError`. It replaces the player with "This video can't play here." and an **Open in YouTube** `Pressable` (`minHeight: tapTarget`) that calls `openInApp(card.url)`.
  4. In `analytics.ts`, add `video_play: Record<string, never>` (sent once per screen on the first `playing`) and `video_error: { code: number | null }`.
- Check: `pnpm typecheck && pnpm test`. In the simulator, open an embeddable video, then a non-embeddable one, then any video with the network off.
- Done when: The failure boxes in the Success State pass, and PostHog events carry no URL or ID.
- Out of scope: routing from cards. Don't push.

## Task 10-video-player-plan.md · B.4
- Goal: Open YouTube cards in the Video screen instead of the browser.
- Files: `apps/mobile/src/data/open-item.ts` (change), `apps/mobile/src/components/VideoRow.tsx` (change), `apps/mobile/src/components/ItemRow.tsx` (change), `docs/03-scope.md` (tick)
- Size: ~15 lines outside tests
- Steps:
  1. In `open-item.ts`, add the `'video'` target (snippet 6). In `useOpenItem`, call `rememberCard(card)` and then `navigation.navigate('Video', { itemId: card.id })`.
  2. In `VideoRow.tsx`, set the hint to `openTarget(card) === 'video' ? 'Plays video' : 'Opens in browser'`.
  3. In `ItemRow.tsx`, add `video: 'Plays video'` to `hints`. The icon stays `external` for anything other than `reader`, so the type is now complete.
  4. Tick **Foreground in-app video player** in `docs/03-scope.md`.
- Check: `pnpm typecheck && pnpm test`, then run every Phase 4 Success State box in the simulator. Leave the real-iPhone boxes for the Phase 5 audit.
- Done when: Tapping a YouTube card anywhere (Feed, feed page, Topic, Saved) opens the Video screen, and long-press **Open in browser** still works.
- Out of scope: Android testing, remembering video positions. Don't push.
