# Phase 3 Plan: In-App Podcast Player

Implements Phase 3 of [03-scope.md](03-scope.md) against [01-goal.md](01-goal.md) and [02-research.md](02-research.md):

1. **Podcast media catalog & durations**: keep the enclosure URL and MIME type on `items`, and fill `items.duration_s` from `itunes:duration`.
2. **Synced podcast playback state**: a per-user, per-episode position that can move forward or backward, synced across devices, merged on guest sign-up, and deleted with the account.
3. **Background iOS audio playback**: a small `NativeAudio` TurboModule built on `AVPlayer`, with Now Playing, remote commands, and interruption and route-change handling.
4. **Podcast view & player controls**: episode rows with duration and play buttons inside the existing feed screen, a persistent mini player, and a full player sheet.

Database changes went into one forward migration, `supabase/migrations/20261231000001_podcast_player.sql`, rather than into the 5 squashed baselines. Production already held a 324-feed catalog worth keeping, and its schema matched the baselines exactly. The migration is safe to re-run. It ends with `update public.feeds set content_hash = null, etag = null, last_modified = null where kind = 'podcast'`, so the next refresh re-parses every podcast and backfills its episodes. Line references below to `20261229000002`–`04` describe where each change was first written; the final SQL lives in the forward migration.

---

## Approach and Why

### 1. Media catalog: one playable file per episode, parsed on the server

What the code does today:

- The parser already reads enclosures from RSS, Atom `rel=enclosure`, and JSON Feed attachments into `RawItem.enclosures` (`server/src/parse.ts:7`, `:76`, `:99`, `:144`).
- `detectKind` uses them only to label a feed `podcast` (`server/src/normalize.ts:131`).
- `normalizeFeed` uses them only to pick an image (`server/src/normalize.ts:189`). The audio URL is then thrown away.
- `items` has `duration_s` (`20261229000002_tables_and_views.sql:81`), but only the YouTube path fills it (`record_durations`, `20261229000003_functions.sql:1055`).

`feedsmith` already turns `itunes:duration` into seconds (`HH:MM:SS`, `MM:SS`, or plain seconds) as `item.itunes.duration` (`node_modules/feedsmith/dist/namespaces/itunes/parse/utils.mjs:31`), and JSON Feed attachments carry `duration_in_seconds`. So "parsing" here means mapping those fields and clamping bad values. We don't need our own duration parser.

The changes:

- **`RawItem.durationS`** (`server/src/types.ts`): set from `item.itunes?.duration` for RSS, and from the first attachment's `duration_in_seconds` for JSON Feed (`server/src/parse.ts`).
- **`pickMedia(enclosures, base)`** (`server/src/normalize.ts`): picks the first `audio/*` enclosure, then the first `video/*`, then an untyped one whose path ends in a known media extension. It resolves the result with `absoluteUrl` (http/https only). It does not use `normalizeUrl`, because that would strip the tracking-redirect query strings podcast hosts depend on.
- **`cleanDuration(seconds)`**: rounds to whole seconds and returns `null` outside 1 s–24 h.
- **`ItemRow` gets `media_url`, `media_type`, `duration_s`.** `detectKind` counts items where `pickMedia` returns a file, so video-podcast feeds (`video/mp4`) become `podcast` too, as the scope asks ("audio/video enclosure URLs").
- **Schema**: add `items.media_url text` and `items.media_type text`. `ingest_feed` reads them from the payload and writes them in both the insert and the `on conflict do update`. It also adds them to the `is distinct from` tuple, so a refresh rewrites existing episodes. That is the "backfilling existing episodes on refresh" in the scope. `duration_s` is written as `coalesce(excluded.duration_s, i.duration_s)`, so a refresh never wipes a YouTube duration that `record_durations` filled.
- **Read path**: add `media_url` to `public.item_cards` and to the return tables of `get_timeline`, `get_feed_items`, and `get_saved`. All three feed the same `ItemCard` type (`apps/mobile/src/lib/api.ts:7`). `media_type` stays server-side because the player doesn't need it.

Private feeds need nothing extra. Items of a private feed are already hidden by the `items` RLS policy, `item_cards` (security invoker), and the owner check in `get_timeline` ([06-phase-2-plan.md](06-phase-2-plan.md)). So a tokenized enclosure URL is only visible to its owner.

### 2. Playback state: a new `playback_state` table, last write wins

`reading_state` is per timeline and only moves forward (`set_reading_position`, `20261229000003_functions.sql:130`). Podcast positions are per episode and must move backward too, so a re-listen can rewind. They get their own table:

- **`public.playback_state(user_id, item_id, position_s, updated_at)`**, keyed on `(user_id, item_id)`. The FK to `auth.users` is `on delete cascade`, so account deletion through `auth.admin.deleteUser` (`supabase/functions/api/index.ts:131`) removes it. The FK to `items` is also `on delete cascade`: a deleted episode's position is worthless, and it shouldn't block the private-feed prune the way bookmarks do.
- **`set_playback(p_item_id, p_position_s, p_at)`** is a security-invoker SQL function. RLS applies, so like `likes` (`20261229000004_rls_and_grants.sql:70`) the item must be one the caller can see. It upserts only when `p_at` is newer than the stored `updated_at`. `p_at` is the time the user actually listened (the client clock). The mobile mutation replays offline (`registerMutations`, `apps/mobile/src/data/mutations.ts:12`), so a stale replay from one device must not overwrite a newer position from another. A `updated_at <= now() + 5 minutes` check (the same rule as `likes_created_sane`) caps how far a fast clock can jump ahead.
- **`merge_guest`** copies the guest's rows with the same newest-wins rule. Inside the private-feed dedupe branch (`20261229000003_functions.sql:395`), it first remaps rows by `item_key` onto the account's copy of the feed, because the guest's feed and its items are deleted right after.
- **The client reads** `playback_state` directly, newest 500 rows, as one query (`['library', 'playback']`), just as `usePositions` reads `reading_state` (`apps/mobile/src/data/position.ts:21`).

Finished episodes have no separate flag. An episode counts as played when `position_s >= duration - 30 s`, and playing a played episode restarts it from 0. Both rules are pure functions in `apps/mobile/src/lib/playback.ts`, tested with `node --test`.

### 3. Background audio: a hand-written `NativeAudio` TurboModule over `AVPlayer`

[02-research.md](02-research.md) item 3 already weighed the libraries, and every third-party option had a blocker. The app already ships a hand-written TurboModule (`apps/mobile/specs/NativeDevice.ts`, `ios/BetterRSS/RCTNativeDevice.mm`), so this follows that pattern. It adds no npm package, no Pod, and no new privacy-manifest surface. `AVFoundation` and `MediaPlayer` use none of Apple's required-reason APIs.

The module has a thin surface. It holds no queue and has no item IDs or knowledge of Supabase:

- **Methods**: `load(url, title, artist, artworkUrl, startAt, rate, token)`, `play()`, `pause()`, `seekTo(seconds)`, `setRate(rate)`, `stop()`.
- **One event**, `onStatus { position, duration, playing, buffering, ended, rate, error, token }`, declared as a `CodegenTypes.EventEmitter`. This needs `RCTNativeAudio` to inherit from `NativeAudioSpecBase`, which provides `emitOnStatus:` (React Native docs, *Native Modules: Custom Events*, checked through Context7 on 2026-12-30).
- **When it emits**: every 1 s through `addPeriodicTimeObserverForInterval`, and on `timeControlStatus` changes, `AVPlayerItemDidPlayToEndTimeNotification`, and item failure.
- **Audio session**: category `AVAudioSessionCategoryPlayback` with mode `AVAudioSessionModeSpokenAudio`, activated on first `play`. Spoken-audio mode makes navigation prompts pause the podcast instead of talking over it.
- **Rate**: the module keeps the rate itself, because the deployment target is iOS 15.1 (`project.pbxproj:279`) and `AVPlayer.defaultRate` is iOS 16+. `play` sets `player.rate` rather than calling `playImmediatelyAtRate:`, which keeps AVPlayer's stall protection for streams. `onStatus` reports `rate`, so a lock-screen speed change reaches JS.
- **Resume**: `play` holds the rate until the item is ready and the resume seek has landed, so audio never starts at 0:00. Until a seek lands, `position` reports the seek target rather than `currentTime`, so JS never saves about 0 as the resume point.
- **Load token**: JS numbers each `load`, and every `onStatus` echoes that number. The store drops events from an older load, so a late tick from the previous episode isn't credited to the new one.
- **Now Playing**: `MPNowPlayingInfoCenter` gets title, artist (the feed title), duration, elapsed time, rate, default rate, and artwork. Artwork is fetched once with `NSURLSession` and dropped if a different episode loaded in the meantime. It updates on load, play/pause, seek, and rate change, not every second, because iOS extrapolates from the rate.
- **Remote commands**: `play`, `pause`, `togglePlayPause`, `skipBackward` (15 s), `skipForward` (30 s), `changePlaybackPosition` (lock-screen scrubbing), and `changePlaybackRate`. Next and previous track are disabled.
- **Interruptions**: `AVAudioSessionInterruptionNotification` pauses on *began*, and resumes on *ended* only when `AVAudioSessionInterruptionOptionShouldResume` is set. `AVAudioSessionRouteChangeNotification` with `OldDeviceUnavailable` (headphones out, AirPods removed) pauses.
- **Info.plist**: add `UIBackgroundModes = [audio]`. No ATS exception: `NSAllowsArbitraryLoadsForMedia` only covers encrypted media (FairPlay, secure HLS), and on iOS 26 it did not let `AVPlayer` load a plain `http://` MP3 (`-1022`). Instead `pickMedia` upgrades `http://` enclosures to `https://`, which nearly every podcast host serves.

On the JS side, `apps/mobile/src/lib/player.ts` holds a small external store (`useSyncExternalStore`): the current `ItemCard`, the latest status, and the rate. It also keeps the last episode and the rate in MMKV, so the mini player comes back after a relaunch. `usePlaybackSync()` is mounted once in `RootNavigator`, like `useOfflineSync` (`apps/mobile/src/navigation.tsx:105`). It saves the position through the `['playback']` mutation:

- on pause, seek, and episode end
- every 15 s of playback
- when the app goes to the background

When audio is playing in the background, iOS keeps the JS thread alive, so these saves still go out.

### 4. Podcast view inside the feed screen, plus a persistent player

As [02-research.md](02-research.md) recommends, there's no new podcast route. `FeedPageScreen` already renders every item through `CardRow` (`apps/mobile/src/components/CardRow.tsx:5`). `CardRow` gains a third branch: `feed_kind === 'podcast' && media_url` → `EpisodeRow`. So the podcast's own feed screen, the timeline, Saved, and Topic lists all show the same playable row. Following the Experience Principles in [01-goal.md](01-goal.md):

- **`EpisodeRow`**: MetaLine, title (2 lines), then a 44 pt play/pause button, the length ("42 min"), "18 min left" once started, or "Played", and a hairline progress bar.
  - Tapping the row plays the episode. If it's already the current episode, it opens the full player. Long-press keeps the existing `CardMenu` (Share, Copy link, View feed, Open in browser).
  - No helper text. The visible label comes from `episodeLabel` (`apps/mobile/src/lib/playback.ts`). VoiceOver gets `episodeLabel(…, true)`, which spells out the units ("1 hour 5 minutes left"). It doesn't use `spokenDuration`, because seconds would be noise in a rounded time-left label.
- **`PlayerBar` (mini player)**: artwork, title, play/pause, and +30 s.
  - On tab screens it sits above the tabs inside the custom `TabBar` (`apps/mobile/src/components/TabBar.tsx`).
  - Each pushed screen (FeedPage, Reader, Saved, Topic, FeedList) renders its own bar at its bottom, through `Stack.Navigator screenLayout={withPlayerBar}`, so it slides in and out with the screen like a toolbar.
  - Sheets and modals render none and leave the bar underneath in place, so opening a sheet never makes the bar jump.
- **Measured lengths**: the store keeps up to 300 native-measured durations in MMKV (`player.ts`, `durations`), because feeds often get `itunes:duration` wrong. `lengthOf(card)` prefers them, and `EpisodeRow` uses it for its label.
- **`PlayerScreen`** (formSheet, like `Appearance`): artwork, title, feed title, a `Scrubber`, −15 / play-pause / +30, and a speed button that cycles 1×, 1.25×, 1.5×, 1.75×, 2×, 0.75×.
  - `Scrubber` is a `View` with responder handlers, so no slider dependency.
  - It has `accessibilityRole="adjustable"`, with increment/decrement moving ±15 s and `accessibilityValue` reading "12 minutes 3 seconds of 45 minutes".
- **Positions show instantly.** The `['playback']` mutation's `onMutate` writes the new position into the query cache, the same optimistic pattern as `['position']`.
- **Empty state**: `FeedPageScreen` says "No episodes yet." for podcasts, and "No articles yet." stays for everything else.
- **Fallback**: podcast items without a `media_url` (old episodes past the 200-item ingest window, or feeds with only page links) keep today's behavior and open in the in-app browser (`openTarget`, `apps/mobile/src/data/open-item.ts:8`).

---

## Alternatives Rejected

- **`react-native-track-player`, `react-native-video` v7, `expo-audio`, `react-native-audio-api`**: [02-research.md](02-research.md) found a blocker in each: a commercial licence, a frozen or bridgeless-broken v4, a beta Nitro v7, the Expo runtime, or the wrong API shape. Each would also add a Pod and privacy-manifest surface on RN 0.88. A ~250-line module we own is simpler to keep alive.
- **A separate `item_media` table, or storing every enclosure**: an episode plays one file. Two columns on `items` match how `image_url` already works.
- **Probing durations on the server (HEAD or ID3 reads)**: adds fetch cost and SSRF surface for something `itunes:duration` and `AVPlayer` already provide. The native player's real duration wins in the UI, and it's never written back.
- **Reusing `reading_state` for episodes**: it's forward-only and keyed by timeline. Bending it would weaken a rule the timeline depends on.
- **Client upserts straight into `playback_state`**: PostgREST upserts can't say "only if newer", so offline replays could rewind another device's position.
- **A dedicated Podcast route or tab**: duplicates `FeedPageScreen` (header, left-off marker, paging) for no user gain.
- **Syncing playback speed in `preferences`**: not in scope. Speed is a per-device habit, so it lives in MMKV.
- **Queue / Up Next, downloads, sleep timer, chapters**: not in Phase 3. Chapters are Phase 6 (*Podcast chapter markers*).
- **Playing video enclosures as video**: Phase 3 is audio. `AVPlayer` plays a video file's audio track with no layer attached, which also keeps it running in the background.

---

## Files to Change

| File | Change | Why |
| --- | --- | --- |
| `server/src/types.ts` | change | `RawItem.durationS`; `ItemRow.media_url`, `media_type`, `duration_s` |
| `server/src/parse.ts` | change | Map `itunes.duration` (RSS) and `duration_in_seconds` (JSON Feed) |
| `server/src/normalize.ts` | change | `pickMedia`, `cleanDuration`, media-aware `detectKind`, new `ItemRow` fields |
| `supabase/migrations/20261231000001_podcast_player.sql` | new | `items.media_url`, `items.media_type`; `item_cards.media_url`; `public.playback_state` with RLS and grants; `ingest_feed` media and duration columns; `media_url` on `get_timeline`, `get_feed_items`, `get_saved`; `set_playback`; `merge_guest`; podcast validator reset |
| `server/src/database.types.ts`, `apps/mobile/src/lib/database.types.ts` | generated | `pnpm db:types` |
| `apps/mobile/src/lib/api.ts` | change | `ItemCard.media_url` |
| `apps/mobile/src/data/saved-card.ts` | change | Copy `media_url` from `item_cards` |
| `apps/mobile/src/lib/playback.ts` | new | Pure: `resumeAt`, `isPlayed`, `remaining`, `nextRate`, `shouldSave`, `fractionToSeconds` |
| `apps/mobile/src/data/playback.ts` | new | `usePlayback` query, `savePlayback`, `usePlaybackSync` |
| `apps/mobile/src/data/mutations.ts` | change | `['playback']` mutation defaults (optimistic, retry, offline replay) |
| `apps/mobile/specs/NativeAudio.ts` | new | TurboModule spec with the `onStatus` event |
| `apps/mobile/ios/BetterRSS/RCTNativeAudio.h`, `.mm` | new | `AVPlayer`, session, Now Playing, remote commands, interruptions |
| `apps/mobile/ios/BetterRSS.xcodeproj/project.pbxproj` | change | Add the two files (same 4 entries as `RCTNativeDevice`) |
| `apps/mobile/package.json` | change | `codegenConfig.ios.modulesProvider.NativeAudio = "RCTNativeAudio"` |
| `apps/mobile/ios/BetterRSS/Info.plist` | change | `UIBackgroundModes: audio` |
| `apps/mobile/src/lib/player.ts` | new | Player store, actions, MMKV restore |
| `apps/mobile/src/components/EpisodeRow.tsx` | new | Episode row with play button and progress |
| `apps/mobile/src/components/CardRow.tsx` | change | Route playable podcast cards to `EpisodeRow` |
| `apps/mobile/src/lib/analytics.ts` | change | `episode_play` and `player_open` events (no URLs) |
| `apps/mobile/src/components/PlayerBar.tsx` | new | Mini player |
| `apps/mobile/src/components/TabBar.tsx` | change | Render `PlayerBar` above the tabs |
| `apps/mobile/src/navigation.tsx` | change | `Player` route, root `PlayerBar` host, mount `usePlaybackSync` |
| `apps/mobile/src/components/Scrubber.tsx` | new | Accessible seek bar |
| `apps/mobile/src/screens/PlayerScreen.tsx` | new | Full player sheet |
| `apps/mobile/src/screens/FeedPageScreen.tsx` | change | "No episodes yet." for podcasts |
| Tests | change/new | `server/test/{parse,normalize,cases,ingest.db,feed-page,playback,guest,rls}.test.ts`, `apps/mobile/test/playback.test.ts` |

---

## Code Snippets for Non-Obvious Parts

### 1. Picking the playable file (`server/src/normalize.ts`)

```ts
const MEDIA_PATH = /\.(mp3|m4a|m4b|aac|ogg|oga|opus|wav|flac|mp4|m4v|mov)$/i;
const MAX_DURATION_S = 24 * 60 * 60;

export function pickMedia(enclosures: RawItem['enclosures'], base: string): { url: string; type: string | null } | null {
  const typed = (prefix: string) => enclosures.find((e) => e.type?.toLowerCase().startsWith(prefix));
  const untyped = () =>
    enclosures.find((e) => {
      if (e.type) return false;
      try {
        return MEDIA_PATH.test(new URL(e.url, base).pathname);
      } catch {
        return false;
      }
    });
  const chosen = typed('audio/') ?? typed('video/') ?? untyped();
  // absoluteUrl, not normalizeUrl: keep tracking-redirect query strings intact.
  const url = chosen ? absoluteUrl(chosen.url, base) : null;
  return chosen && url ? { url, type: chosen.type?.toLowerCase() ?? null } : null;
}

export const cleanDuration = (seconds: number | undefined): number | null =>
  seconds !== undefined && Number.isFinite(seconds) && seconds >= 1 && seconds <= MAX_DURATION_S ? Math.round(seconds) : null;

function detectKind(feedUrl: string, items: RawItem[]): FeedKind {
  if (/youtube\.com\/feeds\/videos\.xml/.test(feedUrl)) return 'video';
  const media = items.filter((item) => pickMedia(item.enclosures, feedUrl)).length;
  return items.length > 0 && media / items.length >= 0.5 ? 'podcast' : 'article';
}
```

### 2. `ingest_feed` backfill without clobbering YouTube durations (`20261229000003_functions.sql`)

```sql
  with incoming as (
    select * from jsonb_to_recordset(p_items) as x(
      item_key text, url text, title text, summary text, content_html text, image_url text,
      author text, published_at timestamptz, first_seen_at timestamptz, sort_at timestamptz,
      reader_ready boolean, media_url text, media_type text, duration_s integer)
  ), upserted as (
    insert into public.items as i (feed_id, item_key, url, title, summary, content_html,
                                   image_url, author, published_at, first_seen_at, sort_at,
                                   reader_ready, media_url, media_type, duration_s)
    select v_feed_id, item_key, url, coalesce(title, ''), coalesce(summary, ''), content_html,
           image_url, author, published_at, first_seen_at, sort_at, coalesce(reader_ready, false),
           media_url, media_type, duration_s
    from incoming
    order by sort_at, published_at nulls first
    on conflict (feed_id, item_key) do update set
      url = excluded.url, title = excluded.title, summary = excluded.summary,
      content_html = excluded.content_html, image_url = excluded.image_url,
      author = excluded.author, published_at = excluded.published_at,
      reader_ready = excluded.reader_ready,
      media_url = excluded.media_url, media_type = excluded.media_type,
      duration_s = coalesce(excluded.duration_s, i.duration_s)
    where (i.url, i.title, i.summary, i.content_html, i.image_url, i.author, i.published_at,
           i.reader_ready, i.media_url, i.media_type, i.duration_s)
          is distinct from
          (excluded.url, excluded.title, excluded.summary, excluded.content_html,
           excluded.image_url, excluded.author, excluded.published_at, excluded.reader_ready,
           excluded.media_url, excluded.media_type, coalesce(excluded.duration_s, i.duration_s))
    returning (xmax = 0) as inserted
  )
```

### 3. Playback table, newest-wins RPC, and RLS

```sql
-- 20261229000002_tables_and_views.sql
create table public.playback_state (
  user_id uuid not null default auth.uid(),
  item_id bigint not null,
  position_s integer not null,
  updated_at timestamptz not null default now(),
  constraint playback_state_pkey primary key (user_id, item_id),
  constraint playback_state_position_s_check check (position_s >= 0),
  constraint playback_state_updated_sane check (updated_at <= now() + interval '5 minutes'),
  constraint playback_state_item_id_fkey foreign key (item_id) references public.items(id) on delete cascade,
  constraint playback_state_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade
);
create index playback_state_item on public.playback_state (item_id);
create index playback_state_recent on public.playback_state (user_id, updated_at desc);

-- 20261229000003_functions.sql (security invoker: RLS decides which items are playable)
create or replace function public.set_playback(p_item_id bigint, p_position_s integer, p_at timestamptz)
 returns void
 language sql
 set search_path = ''
as $$
  insert into public.playback_state as p (user_id, item_id, position_s, updated_at)
  values ((select auth.uid()), p_item_id, greatest(p_position_s, 0), p_at)
  on conflict (user_id, item_id) do update
    set position_s = excluded.position_s, updated_at = excluded.updated_at
    where excluded.updated_at > p.updated_at;
$$;

-- 20261229000004_rls_and_grants.sql
alter table public.playback_state enable row level security;
create policy "own playback" on public.playback_state
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.items i
      join public.feeds f on f.id = i.feed_id
      where i.id = item_id and (f.owner_id is null or f.owner_id = (select auth.uid()))
    )
  );
grant select, insert, update on public.playback_state to authenticated;
-- and add public.set_playback(bigint, integer, timestamptz) to the authenticated execute list
```

### 4. `merge_guest` additions (`20261229000003_functions.sql`)

```sql
      -- Inside the private-feed dedupe branch, before `delete from public.feeds where id = v_gfeed.id`:
      insert into public.playback_state as p (user_id, item_id, position_s, updated_at)
      select auth.uid(), ai.id, g.position_s, g.updated_at
      from public.playback_state g
      join public.items gi on gi.id = g.item_id and gi.feed_id = v_gfeed.id
      join public.items ai on ai.feed_id = v_afeed and ai.item_key = gi.item_key
      where g.user_id = v_guest
      on conflict (user_id, item_id) do update
        set position_s = excluded.position_s, updated_at = excluded.updated_at
        where excluded.updated_at > p.updated_at;

  -- After the reading_state copy:
  insert into public.playback_state as p (user_id, item_id, position_s, updated_at)
  select auth.uid(), g.item_id, g.position_s, g.updated_at
  from public.playback_state g where g.user_id = v_guest
  on conflict (user_id, item_id) do update
    set position_s = excluded.position_s, updated_at = excluded.updated_at
    where excluded.updated_at > p.updated_at;
```

### 5. `NativeAudio` spec (`apps/mobile/specs/NativeAudio.ts`)

```ts
import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type AudioStatus = {
  position: number;
  duration: number;
  playing: boolean;
  buffering: boolean;
  ended: boolean;
  rate: number;
  error: string | null;
  token: number;
};

export interface Spec extends TurboModule {
  load(url: string, title: string, artist: string, artworkUrl: string | null, startAt: number, rate: number, token: number): void;
  play(): void;
  pause(): void;
  seekTo(seconds: number): void;
  setRate(rate: number): void;
  stop(): void;
  readonly onStatus: CodegenTypes.EventEmitter<AudioStatus>;
}

export default TurboModuleRegistry.get<Spec>('NativeAudio');
```

### 6. Interruptions and remote commands (`RCTNativeAudio.mm`, excerpt)

```objc
- (void)handleInterruption:(NSNotification *)note
{
  NSUInteger type = [note.userInfo[AVAudioSessionInterruptionTypeKey] unsignedIntegerValue];
  if (type == AVAudioSessionInterruptionTypeBegan) {
    [self emitStatus];  // AVPlayer has already paused; tell JS
  } else {
    NSUInteger options = [note.userInfo[AVAudioSessionInterruptionOptionKey] unsignedIntegerValue];
    if (options & AVAudioSessionInterruptionOptionShouldResume) [self play];
  }
}

- (void)handleRouteChange:(NSNotification *)note
{
  NSUInteger reason = [note.userInfo[AVAudioSessionRouteChangeReasonKey] unsignedIntegerValue];
  if (reason == AVAudioSessionRouteChangeReasonOldDeviceUnavailable) {
    dispatch_async(dispatch_get_main_queue(), ^{ [self pause]; });
  }
}

- (void)setUpRemoteCommands
{
  MPRemoteCommandCenter *center = MPRemoteCommandCenter.sharedCommandCenter;
  center.skipBackwardCommand.preferredIntervals = @[@15];
  center.skipForwardCommand.preferredIntervals = @[@30];
  center.changePlaybackRateCommand.supportedPlaybackRates = @[@0.75, @1, @1.25, @1.5, @1.75, @2];
  center.nextTrackCommand.enabled = NO;
  center.previousTrackCommand.enabled = NO;
  __weak RCTNativeAudio *weakSelf = self;
  [center.changePlaybackPositionCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
    [weakSelf seekTo:((MPChangePlaybackPositionCommandEvent *)event).positionTime];
    return MPRemoteCommandHandlerStatusSuccess;
  }];
  // play, pause, togglePlayPause, skipBackward, skipForward, changePlaybackRate follow the same shape
}
```

### 7. When to save, and where to resume (`apps/mobile/src/lib/playback.ts`)

```ts
export const PLAYED_TAIL_S = 30;
export const SAVE_EVERY_S = 15;
export const RATES = [1, 1.25, 1.5, 1.75, 2, 0.75] as const;

export const isPlayed = (position: number, duration: number | null): boolean =>
  duration !== null && duration > 0 && position >= duration - PLAYED_TAIL_S;

export const resumeAt = (saved: number | undefined, duration: number | null): number =>
  saved === undefined || isPlayed(saved, duration) ? 0 : Math.max(0, saved - 2); // 2 s of context

export function shouldSave(lastSaved: number | null, status: { position: number; playing: boolean; ended: boolean }): boolean {
  if (status.ended || !status.playing) return lastSaved === null || Math.abs(status.position - lastSaved) >= 1;
  return lastSaved === null || Math.abs(status.position - lastSaved) >= SAVE_EVERY_S;
}

export const nextRate = (rate: number): number => RATES[(RATES.indexOf(rate as (typeof RATES)[number]) + 1) % RATES.length] ?? 1;
```

### 8. Where the mini player lives (`apps/mobile/src/navigation.tsx`)

```tsx
const OVERLAY_ROUTES = new Set<keyof RootStackParams>(['SaveTo', 'FeedTags', 'CollectionEdit', 'Appearance', 'Auth', 'Player']);

// Pushed screens carry their own mini player, so it slides in and out with the screen like a toolbar.
// Tabs get theirs from TabBar; sheets and modals show none and leave the one underneath in place.
function withPlayerBar({ route, children }: { route: { name: string }; children: ReactNode }) {
  if (route.name === 'Tabs' || OVERLAY_ROUTES.has(route.name as keyof RootStackParams)) return <>{children}</>;
  return (
    <View style={styles.column}>
      {children}
      <PlayerBar bottomInset />
    </View>
  );
}

// <Stack.Navigator screenOptions={…} screenLayout={withPlayerBar}>
```

---

## Verification

### Automated checks

- `pnpm typecheck` (server `tsc`, mobile `tsc --noEmit`, `deno check` on Edge Functions)
- `pnpm test` (all `server/test/**/*.test.ts` and `apps/mobile/test/**/*.test.ts`)
- `supabase db reset && pnpm db:types` after each schema card, then `pnpm typecheck`
- `cd apps/mobile/ios && bundle exec pod install` after adding the `NativeAudio` spec (codegen runs during pod install), then build the `BetterRSS` scheme in Xcode 26

New and updated tests:

- `server/test/parse.test.ts`: `itunes:duration` in `HH:MM:SS`, `MM:SS`, and seconds forms becomes `durationS`. JSON Feed `duration_in_seconds` too.
- `server/test/normalize.test.ts`: `pickMedia` prefers audio over video over untyped-by-extension, ignores images, resolves relative URLs, and keeps query strings. `cleanDuration` drops 0, negative, NaN, and over 24 h. A feed with only `video/mp4` enclosures is a `podcast`.
- `server/test/cases.test.ts`: a podcast seam fixture runs end to end with `media_url` and `duration_s` set, and the `HTTP_URL` invariant also covers `media_url`.
- `server/test/ingest.db.test.ts`: media columns are inserted. A re-ingest with a new enclosure counts as an update (the backfill). A re-ingest without a duration keeps the stored `duration_s`.
- `server/test/feed-page.test.ts`: `get_feed_items` and `get_timeline` return `media_url`.
- `server/test/playback.test.ts` (new):
  - a position moves backward when `p_at` is newer
  - an older `p_at` is ignored
  - a far-future `p_at` is rejected (`23514`)
  - a user can't set a position on another user's private item (`42501`)
  - users are isolated, and anon is closed out
  - deleting `auth.users` cascades the user's rows
- `server/test/guest.test.ts`:
  - a guest's positions move to the account, and the newer side wins on overlap
  - private-feed dedupe remaps positions by `item_key`
  - nothing is left behind for the guest
- `server/test/rls.test.ts`: add `playback_state` to the read, write, and policy allowlists, and `set_playback` to the authenticated function allowlist.
- `apps/mobile/test/playback.test.ts` (new): `isPlayed`, `resumeAt`, `shouldSave`, `nextRate`, `remaining`, `fractionToSeconds`.

### Success State (from `01-goal.md`, plus Phase 3)

- [x] On a fresh install, the Feed tab shows starter items with no sign-up, and a new anonymous user appears in `auth.users`.
- [x] Pasting `https://www.theverge.com` in Explore shows a preview card (after the "Add feed" dialog's Add). Tapping Follow adds a row to `follows`, and the feed's items appear in the Feed tab after a pull to refresh.
- [x] Signing in as a guest with follows to an existing account merges the follows into that account, and `private.merge_tokens` holds no token for the guest.
- [x] Following a podcast (for example `https://feeds.npr.org/510289/podcast.xml`) shows its episodes in the feed screen with lengths and play buttons. Their `items` rows have `media_url` and `duration_s` set.
- [ ] Tapping play starts audio. Locking the phone keeps it playing, and the lock screen shows the title, feed, artwork, scrubber, ±15/30 s, and play/pause, all of which work.
- [ ] Removing AirPods or headphones pauses playback. An incoming call pauses it, and it resumes after the call ends.
- [ ] Changing speed to 1.5× takes effect at once and shows the same speed on the lock screen.
- [x] Listening for 2 minutes writes a `playback_state` row. On a second device signed into the same account, the episode shows "… left" and resumes within a few seconds of that position. Scrubbing back on either device moves the stored position backward.
- [x] A guest who listened to an episode signs in to an existing account, and the account's `playback_state` holds that episode's position.
- [x] Deleting the account leaves no `playback_state` rows for that user.
- [x] An episode with an `http://` enclosure plays.

Simulator evidence for the three open player boxes, checked 2026-12-31 on iOS 26.3 with a MediaRemote test tool:
- **Verified:**
  - Audio keeps playing and saving while locked, at the chosen speed.
  - The app becomes the active Now Playing app.
  - It publishes the title, feed, 768 px artwork, the real duration, elapsed time, and the playback and default rate (1.5, then 1.25, then 0 when paused).
  - Play, pause, toggle, skip back 15 s, skip forward 30 s, seek to a position, and change rate all work, and the in-app player follows them.
- **Still needs a real iPhone:**
  - The simulator draws no Now Playing card on the lock screen and has no working Control Center.
  - It mixes audio with other apps instead of interrupting, so a call can't be tested.
  - It can't remove headphones.

These three boxes stay open. Running them on a real iPhone is now part of the Phase 5 **Design system & screen-by-screen UX audit** in [03-scope.md](03-scope.md), so Phase 3 is closed without them.

---

## Risks

- **ATS and `http://` enclosures**: `pickMedia` upgrades them to `https://` (verified in the simulator). A host with no HTTPS, or a tracking redirect that hops to `http://`, will fail with "Can't play". The only fix for those is a global `NSAllowsArbitraryLoads`, which we don't want.
- **Backfill reach**: existing episodes are only rewritten when a feed's body changes (`refreshFeed` skips identical hashes and 304s, `server/src/refresh.ts:113`), and only for the newest 200 items (`MAX_ITEMS_PER_INGEST`). With the planned database reset this doesn't matter. Otherwise, see the NOTE at the top.
- **Reclassified feeds**: counting `video/*` enclosures turns a few blogs with MP4 attachments into `podcast`. Their posts then show as episodes instead of opening in the Reader. If this matters, `site_rules` can't fix it today, so watch the catalog after deploy. The fallback is to count audio only.
- **Clock skew**: last-write-wins uses client time. A phone clock up to 5 minutes fast can win a race it shouldn't. That's acceptable for a listening position, and the check constraint caps it.
- **Background JS saves**: the 15 s saves rely on iOS keeping the app alive while audio plays. If the app is killed, the last save is at most 15 s old, and native `onStatus` on pause covers the common case.
- **Codegen event emitters**: `RCTNativeAudio` must subclass `NativeAudioSpecBase`, and `emitOnStatus:` must run after JS subscribes. Guard emits with a `hasListeners`-style flag set in `load`.
- **Remote-command lifetime**: `MPRemoteCommandCenter` targets are global. Register them once (module init), or they double-fire.
- **Android**: the full Android app is Phase 7 and out of scope. So the app still launches there, both specs load with `TurboModuleRegistry.get`, which returns `null` on Android. `player.ts` exports `audioAvailable`, and `CardRow` shows episodes as plain cards when it's false. `lib/device.ts` provides fallbacks for the rest: Safari opens through `Linking`, OPML export shares text, pickers act cancelled, and Copy link is hidden. Gradle points at the repo-root `node_modules`, where pnpm hoists React Native.
- **Privacy**: never put `media_url` into analytics or crash events, because private-feed enclosures can carry tokens. `episode_play` sends only `{ source, resumed }`.

---

## Phases & Task Cards

### Phase A: Podcast Media Catalog & Durations
- [x] Task A.1 — Parse `itunes:duration` / JSON Feed durations and pick the playable enclosure in `parse.ts` and `normalize.ts`
- [x] Task A.2 — Add `items.media_url` / `media_type`, write them in `ingest_feed`, and expose `media_url` through `item_cards` and the three card RPCs
- [x] Task A.3 — Regenerate DB types and add `ItemCard.media_url` on mobile

### Phase B: Synced Podcast Playback State
- [x] Task B.1 — Add `playback_state`, RLS, grants, and `set_playback`
- [x] Task B.2 — Merge guest playback state in `merge_guest`
- [x] Task B.3 — Regenerate DB types, add pure playback rules, and add the `usePlayback` query and `['playback']` mutation

### Phase C: Background iOS Audio Playback
- [x] Task C.1 — Add the `NativeAudio` TurboModule (`AVPlayer` load/play/pause/seek/rate and `onStatus`)
- [x] Task C.2 — Add background audio, Now Playing, remote commands, and interruption and route handling (the real-iPhone checks moved to the Phase 5 UX audit in `03-scope.md`)
- [x] Task C.3 — Add the JS player store and `usePlaybackSync`

### Phase D: Podcast View & Player Controls
- [x] Task D.1 — Add `EpisodeRow` and route playable podcast cards to it
- [x] Task D.2 — Add the persistent `PlayerBar` above the tabs and under pushed screens
- [x] Task D.3 — Add the accessible `Scrubber`
- [x] Task D.4 — Add `PlayerScreen` and the podcast empty state (the real-iPhone checks moved to the Phase 5 UX audit in `03-scope.md`)

---

## Task 08-podcast-player-plan.md · A.1
- Goal: Turn enclosures and `itunes:duration` into `media_url`, `media_type`, and `duration_s` on every normalized item, and label video-enclosure feeds `podcast`.
- Files: `server/src/types.ts` (change), `server/src/parse.ts` (change), `server/src/normalize.ts` (change), `server/test/parse.test.ts` (test), `server/test/normalize.test.ts` (test), `server/test/cases.test.ts` (test), `server/test/support.ts` (test)
- Size: ~45 lines outside tests
- Steps:
  1. In `types.ts`, add `durationS?: number` to `RawItem`, and `media_url: string | null; media_type: string | null; duration_s: number | null` to `ItemRow`.
  2. In `parse.ts`, set `durationS: item.itunes?.duration` in the RSS case and `durationS: item.attachments?.find((a) => a.duration_in_seconds)?.duration_in_seconds` in the JSON case.
  3. In `normalize.ts`, add `pickMedia` and `cleanDuration` (snippet 1), switch `detectKind` to `pickMedia`, and fill the three new fields in `normalizeFeed`.
  4. Add a podcast fixture to `support.ts` (RSS with `xmlns:itunes`, one `audio/mpeg` enclosure with a tracking query string, one untyped `.m4a`, durations `1:02:03`, `45:00`, `90`, `0`) and cover it in the three tests. Add `item.media_url` to the `HTTP_URL` invariant in `cases.test.ts`.
- Check: `pnpm typecheck && pnpm test server/test/parse.test.ts server/test/normalize.test.ts server/test/cases.test.ts server/test/ingest.test.ts server/test/ingest-flow.test.ts`
- Done when: The fixture normalizes to the expected `media_url` (query string intact), `media_type`, and `duration_s` (`3723`, `2700`, `90`, `null`), and every existing test still passes. `ingest_feed` ignores the extra JSON keys until A.2.
- Out of scope: SQL, mobile. Don't push.

## Task 08-podcast-player-plan.md · A.2
- Goal: Store media and durations on `items`, backfill them on re-ingest without wiping YouTube durations, and return `media_url` on every item card.
- Files: `supabase/migrations/20261229000002_tables_and_views.sql` (change), `supabase/migrations/20261229000003_functions.sql` (change), `server/test/ingest.db.test.ts` (test), `server/test/feed-page.test.ts` (test), `server/test/timeline.test.ts` (test)
- Size: ~35 lines outside tests
- Steps:
  1. Add `media_url text` and `media_type text` to `public.items`. Append `i.media_url` to `public.item_cards`.
  2. Replace the `incoming`/`upserted` CTEs in `ingest_feed` with snippet 2.
  3. Append `media_url text` to the `returns table(...)` of `get_timeline`, `get_feed_items`, and `get_saved`, and `c.media_url` to their select lists (keep it last).
  4. Tests:
     - insert stores media and duration
     - a changed enclosure counts as `updated`
     - a re-ingest with `duration_s: null` keeps a stored `duration_s`
     - `get_feed_items` / `get_timeline` return `media_url`
- Check: `pnpm test server/test/ingest.db.test.ts server/test/feed-page.test.ts server/test/timeline.test.ts server/test/private-feeds.test.ts server/test/rls.test.ts server/test/library.test.ts`
- Done when: All listed tests pass, and `record_durations` still fills only `null` durations.
- Out of scope: `database.types.ts` (A.3), `media_type` on the client. Don't push.

## Task 08-podcast-player-plan.md · A.3
- Goal: Sync generated types and carry `media_url` on mobile `ItemCard`.
- Files: `server/src/database.types.ts` (generated), `apps/mobile/src/lib/database.types.ts` (generated), `apps/mobile/src/lib/api.ts` (change), `apps/mobile/src/data/saved-card.ts` (change), `docs/03-scope.md` (tick)
- Size: ~5 hand-written lines, plus generated types
- Steps:
  1. `supabase db reset && pnpm db:types`.
  2. Add `media_url: string | null` to `ItemCard` in `api.ts`, and `media_url: data.media_url` in `saved-card.ts`.
  3. Bump `buster` in `apps/mobile/src/lib/query.tsx` from `'phase-3'` to `'podcast-1'`, so persisted cards without `media_url` are dropped. This is a one-word edit.
  4. Tick **Podcast media catalog & durations** in `docs/03-scope.md`.
- Check: `pnpm typecheck && pnpm test`
- Done when: Typecheck passes with `asItemCards` / `asSavedCards` still typed straight from the RPC returns.
- Out of scope: UI. Don't push.

## Task 08-podcast-player-plan.md · B.1
- Goal: Add per-user, per-episode positions that move either way and resolve conflicts newest-wins.
- Files: `supabase/migrations/20261229000002_tables_and_views.sql` (change), `supabase/migrations/20261229000003_functions.sql` (change), `supabase/migrations/20261229000004_rls_and_grants.sql` (change), `server/test/playback.test.ts` (new test), `server/test/rls.test.ts` (test)
- Size: ~45 lines outside tests
- Steps:
  1. Add `public.playback_state` and its indexes (snippet 3).
  2. Add `public.set_playback` after `set_reading_position` (snippet 3).
  3. Enable RLS, add the `"own playback"` policy, grant `select, insert, update` to `authenticated`, and add `public.set_playback(bigint, integer, timestamptz)` to the authenticated execute list.
  4. Write `playback.test.ts` (the cases listed under Verification). Add `playback_state` / `set_playback` to the `rls.test.ts` allowlists and the `userTables` policy list.
- Check: `pnpm test server/test/playback.test.ts server/test/rls.test.ts server/test/private-feeds.test.ts`
- Done when: Positions move backward with a newer `p_at`, ignore older ones, stay private to their user, and cascade on user deletion.
- Out of scope: `merge_guest` (B.2), types (B.3). Don't push.

## Task 08-podcast-player-plan.md · B.2
- Goal: Carry a guest's episode positions into the account on sign-up, including positions on deduplicated private feeds.
- Files: `supabase/migrations/20261229000003_functions.sql` (change), `server/test/guest.test.ts` (test)
- Size: ~20 lines outside tests
- Steps:
  1. In `merge_guest`'s private-feed dedupe branch, add the `item_key` remap before `delete from public.feeds where id = v_gfeed.id` (snippet 4).
  2. After the `reading_state` copy, add the general newest-wins copy (snippet 4).
  3. Tests:
     - guest-only position moves
     - overlap keeps the newer `updated_at`
     - the dedupe remap
     - the third-user isolation test covers `playback_state`
     - nothing is left for the guest
- Check: `pnpm test server/test/guest.test.ts server/test/private-feeds.test.ts`
- Done when: Every listed case passes and existing merge tests are unchanged.
- Out of scope: `prune_guests` (a guest with only positions still gets pruned). Don't push.

## Task 08-podcast-player-plan.md · B.3
- Goal: Give mobile a cached, optimistic, offline-replayed view of playback positions, plus the pure rules for played, resume, and save cadence.
- Files: `server/src/database.types.ts` (generated), `apps/mobile/src/lib/database.types.ts` (generated), `apps/mobile/src/lib/playback.ts` (new), `apps/mobile/src/data/playback.ts` (new), `apps/mobile/src/data/mutations.ts` (change), `apps/mobile/test/playback.test.ts` (new test), `docs/03-scope.md` (tick)
- Size: ~80 lines outside tests
- Steps:
  1. `supabase db reset && pnpm db:types`.
  2. Create `lib/playback.ts` with snippet 7, plus `remaining(position, duration)` and `fractionToSeconds(fraction, duration)`.
  3. Create `data/playback.ts`:
     - `playbackKey = ['library', 'playback']`
     - `usePlayback()`: select `item_id, position_s, updated_at` from `playback_state`, `order updated_at desc`, `limit 500`, mapped to `Record<number, { position_s; updated_at }>`
     - `savePlayback({ itemId, position, at })` → `rpc('set_playback')`
  4. In `mutations.ts`, register `['playback']` with `retry: 3`, `retryDelay`, `mutationFn: savePlayback`, and an `onMutate` that writes the entry when `at` is newer.
  5. Write `apps/mobile/test/playback.test.ts`. Tick **Synced podcast playback state** in `docs/03-scope.md`.
- Check: `pnpm typecheck && pnpm test apps/mobile/test/playback.test.ts`
- Done when: Typecheck passes and the pure rules are covered. Nothing calls the mutation yet.
- Out of scope: Native audio, UI. Don't push.

## Task 08-podcast-player-plan.md · C.1
- Goal: Add a minimal `NativeAudio` TurboModule that streams a URL with `AVPlayer` and reports status to JS.
- Files: `apps/mobile/specs/NativeAudio.ts` (new), `apps/mobile/ios/BetterRSS/RCTNativeAudio.h` (new), `apps/mobile/ios/BetterRSS/RCTNativeAudio.mm` (new), `apps/mobile/ios/BetterRSS.xcodeproj/project.pbxproj` (registration), `apps/mobile/package.json` (registration)
- Size: ~110 lines (`.mm` ~90)
- Steps:
  1. Add the spec (snippet 5).
  2. `RCTNativeAudio.h`: `@interface RCTNativeAudio : NativeAudioSpecBase <NativeAudioSpec>`.
  3. `RCTNativeAudio.mm`, using `RCT_EXPORT_MODULE(NativeAudio)`, `getTurboModule` as in `RCTNativeDevice.mm:27`, and all player work on the main queue:
     - `load` replaces the `AVPlayerItem`, and seeks to `startAt` once the item is ready
     - `play` sets `player.rate`, held until the item is ready and the resume seek has landed
     - `pause`, `seekTo` (tolerance 0.5 s), `setRate`, `stop`
     - a 1 s periodic time observer
     - KVO on `timeControlStatus`
     - `AVPlayerItemDidPlayToEndTimeNotification` and item `status == failed`, all calling `emitOnStatus:`
  4. Register the files in `project.pbxproj` (the same 4 entries as `RCTNativeDevice`), and add `"NativeAudio": "RCTNativeAudio"` to `codegenConfig.ios.modulesProvider`.
  5. `cd apps/mobile/ios && bundle exec pod install`.
- Check: `pnpm typecheck`; Xcode build of `BetterRSS`. In a dev build, run `NativeAudio.load(<mp3>, 't', 'a', null, 0, 1); NativeAudio.play()` from a temporary dev call and watch `onStatus` positions tick.
- Done when: Audio plays in the foreground and status events arrive every second.
- Out of scope: Background mode, Now Playing, remote commands (C.2), JS store (C.3). Don't push.

## Task 08-podcast-player-plan.md · C.2
- Goal: Keep audio playing in the background with lock-screen metadata and controls, and react correctly to interruptions and route changes.
- Files: `apps/mobile/ios/BetterRSS/RCTNativeAudio.mm` (change), `apps/mobile/ios/BetterRSS/Info.plist` (change)
- Size: ~100 lines
- Steps:
  1. Set the session to `AVAudioSessionCategoryPlayback` / `AVAudioSessionModeSpokenAudio`, and call `setActive:YES` on first `play`.
  2. Fill `MPNowPlayingInfoCenter` on load, play/pause, seek, and rate change. Load artwork once with `NSURLSession` and ignore it if the item changed.
  3. Register remote commands once in `init` (snippet 6).
  4. Observe the interruption and route-change notifications (snippet 6).
  5. Info.plist: `UIBackgroundModes = [audio]` (no ATS exception; see Approach §3).
- Check: Device build. Play, lock the phone, and use every lock-screen control. Remove AirPods (it pauses). Call the device (it pauses, then resumes). Play an `http://` enclosure.
- Done when: Every manual check passes, and Control Center shows the correct title, feed, artwork, time, and speed.
- Out of scope: JS. Don't push.

## Task 08-podcast-player-plan.md · C.3
- Goal: One JS source of truth for the current episode, wired to native status and synced positions.
- Files: `apps/mobile/src/lib/player.ts` (new), `apps/mobile/src/data/playback.ts` (change), `apps/mobile/src/navigation.tsx` (change), `docs/03-scope.md` (tick)
- Size: ~95 lines
- Steps:
  1. `player.ts`:
     - an external store `{ card: ItemCard | null; status: AudioStatus; rate: number; loaded: boolean; durations }` with `usePlayer()` via `useSyncExternalStore`
     - actions:
       - `playEpisode(card, savedPosition)`: if it's the same card, call `play`. Otherwise call `load(card.media_url, card.title, card.feed_title, card.image_url ?? card.feed_image_url, resumeAt(...), rate)`, then `play`.
       - `toggle`, `seekBy`, `seekTo`, `cycleRate` (`nextRate`)
     - subscribe once to `NativeAudio.onStatus`
     - persist `{ card, rate }` in `createMMKV({ id: 'player' })`, and restore it paused on launch
  2. In `player.ts`, add `watchPlayback(save)`, which subscribes to the store and calls `save` when `shouldSave` says so. It skips the flush when `resetPlayer` clears the card on sign-out. In `data/playback.ts`, add `usePlaybackSync()`, which feeds `watchPlayback` into `useMutation({ mutationKey: ['playback'] })` and flushes when `AppState` changes to background.
  3. Mount `usePlaybackSync()` in `RootNavigator` next to `useOfflineSync()`.
  4. Tick **Background iOS audio playback** in `docs/03-scope.md`.
- Check: `pnpm typecheck && pnpm test`. On a device, call `playEpisode` from a temporary dev call, listen for 1 minute, and check the `playback_state` row in Supabase Studio.
- Done when: Positions are written about every 15 s while playing and on pause or background, and a relaunch restores the paused episode.
- Out of scope: UI components. Don't push.

## Task 08-podcast-player-plan.md · D.1
- Goal: Show playable podcast items as episode rows with length, progress, and a play button everywhere cards appear, including the podcast's feed screen.
- Files: `apps/mobile/src/components/EpisodeRow.tsx` (new), `apps/mobile/src/components/CardRow.tsx` (change), `apps/mobile/src/lib/analytics.ts` (change)
- Size: ~90 lines
- Steps:
  1. `EpisodeRow`:
     - Built on `CardMenu` (the long-press menu stays) with `MetaLine` and the title (2 lines, `cardTitleStyle`).
     - A row of a 44 pt play/pause `Pressable` (`accessibilityLabel` "Play" / "Pause"), the label (`formatDuration`-style minutes, "N min left", or "Played"), and a hairline progress bar from `usePlayback()` or the live player status.
     - Row press → `playEpisode`, or open `Player` if it's the current episode. Fire `track('episode_play', { source: 'row', resumed })`.
  2. `CardRow`: `card.feed_kind === 'podcast' && card.media_url ? <EpisodeRow …/>`.
  3. `analytics.ts`: add `episode_play: { source: 'row' | 'bar' | 'player'; resumed: boolean }` and `player_open: Record<string, never>`.
- Check: `pnpm typecheck`. In the simulator, follow a podcast, open its feed screen, and tap play on an episode. VoiceOver reads "Play" plus the spoken duration.
- Done when: Episodes show lengths, play from the row, and show progress after listening. Podcast items without `media_url` still open in the browser.
- Out of scope: Mini player, full player. Don't push.

## Task 08-podcast-player-plan.md · D.2
- Goal: Keep a compact player visible on every main screen while an episode is loaded.
- Files: `apps/mobile/src/components/PlayerBar.tsx` (new), `apps/mobile/src/components/TabBar.tsx` (change), `apps/mobile/src/navigation.tsx` (change)
- Size: ~85 lines
- Steps:
  1. `PlayerBar`: nothing when `usePlayer().card` is null. Otherwise a hairline-topped row with 36 pt artwork, the title (1 line), play/pause, and +30 s, each with a 44 pt target. Pressing the row navigates to `Player` (registered in D.4; until then it's a no-op guarded by `navigation.getState().routeNames.includes('Player')`).
  2. `TabBar`: render `<PlayerBar />` above the tab row.
  3. `navigation.tsx`: pass `screenLayout={withPlayerBar}` to `Stack.Navigator`, so each pushed screen renders `<PlayerBar bottomInset />` under its content and tabs, sheets, and modals render none (snippet 8).
- Check: `pnpm typecheck`. In the simulator, start an episode, then switch tabs, push FeedPage and Reader, and open SaveTo over FeedPage. The bar never doubles or jumps.
- Done when: Exactly one bar shows on every non-sheet screen while audio is loaded, and its controls work.
- Out of scope: Full player. Don't push.

## Task 08-podcast-player-plan.md · D.3
- Goal: An accessible seek bar for the full player without a slider dependency.
- Files: `apps/mobile/src/components/Scrubber.tsx` (new), `apps/mobile/src/lib/playback.ts` (change), `apps/mobile/test/playback.test.ts` (test)
- Size: ~70 lines
- Steps:
  1. `Scrubber({ position, duration, onSeek })`:
     - A track `View` using `onStartShouldSetResponder` / `onResponderMove` / `onResponderRelease`. It shows a local drag position while dragging and calls `onSeek(fractionToSeconds(x / width, duration))` on release.
     - Elapsed and remaining labels underneath (`tabular`).
  2. Accessibility: `accessibilityRole="adjustable"`, `accessibilityValue={{ text: \`${spokenDuration(position)} of ${spokenDuration(duration)}\` }}`, and `onAccessibilityAction` increment/decrement for ±15 s.
  3. Clamp `fractionToSeconds` to `[0, duration]`, and cover the edges in the test.
- Check: `pnpm typecheck && pnpm test apps/mobile/test/playback.test.ts`
- Done when: Dragging and VoiceOver swipes both seek, and labels track the drag.
- Out of scope: Chapter markers (Phase 6). Don't push.

## Task 08-podcast-player-plan.md · D.4
- Goal: The full player sheet and the podcast empty state.
- Files: `apps/mobile/src/screens/PlayerScreen.tsx` (new), `apps/mobile/src/navigation.tsx` (change), `apps/mobile/src/screens/FeedPageScreen.tsx` (change), `docs/03-scope.md` (tick)
- Size: ~95 lines
- Steps:
  1. `PlayerScreen`:
     - square artwork (`image_url ?? feed_image_url`), title, and feed title (press → `FeedPage`)
     - `Scrubber`
     - −15 / play-pause / +30 (44 pt and up)
     - a speed button labelled `1.5×` that calls `cycleRate`
     - `track('player_open', {})` on mount
     - no other copy
  2. Register `Player: undefined` in `RootStackParams` and as a `sheet` screen with `sheetAllowedDetents: [1]`.
  3. In `FeedPageScreen`, the empty text is "No episodes yet." when `feed.data?.kind === 'podcast'`.
  4. Run every Success State check above on a device. Tick **Podcast view & player controls** in `docs/03-scope.md`.
- Check: `pnpm typecheck && pnpm test`, then the device Success State checklist.
- Done when: Every Phase 3 Success State box can be ticked.
- Out of scope: Queue, downloads, sleep timer, video surface, Android. Don't push.
