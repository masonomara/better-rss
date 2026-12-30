# Phase 2 Plan: 1.0 Surface Cuts, Private Feeds & Reader Reliability

Implements Phase 2 of [03-scope.md](03-scope.md) against [01-goal.md](01-goal.md) and [02-research.md](02-research.md):
1. Verify mobile TypeScript `5.9.3` alignment (already aligned; tick in scope) and cut unused topic states (`crowd`, `merged`, `topics.merged_into`).
2. Replace public `@username`s and the post-signup `SetProfile` gate with optional private name and photo settings (`PHPickerViewController` + resized JPEG data URI in `public.profiles`).
3. Fix in-app Reader loading failures across Marginal Revolution, YC Blog, and Hacker News.
4. Repair cross-user and Edge Function auth security tests before building Private Feeds.
5. Refuse unambiguous private feed URLs first (standalone milestone), then ship full owner-scoped Private Feeds.

Database changes edit the 5 squashed baseline migrations (`supabase/migrations/20261229000001_init.sql` through `20261229000005_cron.sql`) in place; nobody is using the database yet, so it will be wiped and reset cleanly.

### Design & Engineering Bar
Hold every screen, schema, and code path to a Linear / Apple Notes standard:
- **Simple purpose, design, architecture, and implementation**: cut dead concepts, throwaway scripts, and heuristic bloat.
- **No taglines, helper text, or secondary labels**: if a screen needs explanatory copy to make sense, fix the layout.
- **Elevate UX, DX, and AX together**: every decision should leave the app cleaner for users, smaller for developers, and easier to verify for agents without breaking anything.

---

## Approach and Why

### 1. Cut unused topic states (`crowd` and `merged`)
Nothing in the app or operator tooling produces or reads `topic_source = 'crowd'`, `topic_status = 'merged'`, or `topics.merged_into`. Drop them from `20261229000001_init.sql` and `20261229000002_tables_and_views.sql` (and replace `coalesce(t.merged_into, t.id)` with `ft.topic_id` in `private.feed_topic_weights`). Keep `'rejected'` for operator moderation and keep `public.feeds.merged_into` for feed URL redirects.

### 2. Simplify profiles to private preferred name & photo
Better RSS has no social features or public identity ([01-goal.md](01-goal.md)). Public `@username`s, `username_available`, reserved names, and the `SetProfile` gate add signup friction for no reader benefit.

- **Schema & RLS**: Replace `public.profiles(username, nickname)` with `public.profiles(user_id, preferred_name, avatar_data, created_at, updated_at)`. Drop `set_profile` and `username_available`. Grant `select, insert, update, delete` on `public.profiles` to `authenticated`, guarded by RLS (`auth.uid() = user_id`, plus `is_anonymous = false` on writes, matching `public.preferences`).
- **Photo picker & storage**: Add `pickAvatar(): Promise<string | null>` to `NativeDevice` (`apps/mobile/specs/NativeDevice.ts`, `apps/mobile/ios/BetterRSS/RCTNativeDevice.mm`) via iOS 14+ `PHPickerViewController` (no Photo Library permission prompt, no new npm package). Center-crop and resize on-device to `256×256` JPEG (`0.75` quality, ~15–25 KB) and store as `data:image/jpeg;base64,...` in `public.profiles.avatar_data` (SQL check: `<= 100000` chars and `data:image/(jpeg|png|webp);base64,` prefix). Syncs via Postgres, cascades on `auth.users` deletion, skips Supabase Storage setup, and runs in PGlite.
- **Auth & Profile UX**: Apple, Google, and email signups close the Auth modal immediately with no `SetProfile` gate. When Apple or Google supplies `fullName`, best-effort seed `preferred_name` (`ignoreDuplicates: true`). On `ProfileScreen`, make the account header pressable (Avatar, optional `preferred_name`, `user.email`, `›` — Apple Settings style) to open `ProfileSettingsScreen` directly with no extra `"Profile settings"` row. `ProfileSettingsScreen` has zero helper text or secondary captions: tappable Avatar (`"Remove"` shown only when a photo is set), `"Name"` input, and `"Save"`. Drop username wording from `apps/web/privacy/index.html` and `apps/web/delete/index.html`.

### 3. Fix in-app Reader loading failures (live-diagnosed on Marginal Revolution, YC Blog & Hacker News)
Live runs of `discover` → `normalizeFeed` → `safeFetch` → `extract` → `pickReaderSource` on 2026-12-29 surfaced five bugs:

1. **Short complete feed posts kicked to Safari (Marginal Revolution)**: 7 of 15 MR posts are under 150 words, and 2 (34–35 words, e.g. *"Teortaxes rant on AI"*, *"Kauai notes"*) are complete in `<content:encoded>` while Defuddle extracts 24–25 words (`score = 0.07`). `pickReaderSource` rejects `extracted` (`score < 0.5`) and `feed` (`34 < 40`), kicking the reader to Safari.
   - *Fix*: Return `'feed'` when `extraction?.ok` confirms the page isn't meaningfully longer than the feed (`feedWords >= 10 && extraction.words <= feedWords * 1.25`). Honor `mode === 'feed'` whenever `feedWords > 0`, and seed `marginalrevolution.com` and `ycombinator.com` as `'feed'` in `private.site_rules`.
2. **Score formula blocks every extracted article under 150 words (Hacker News)**: `score = min(1, words/300) * (1 - linkDensity)` with `EXTRACT_MIN_SCORE = 0.5` rejects every page under 150 words even at `0%` link density, kicking short HN essays (`feedWords = 1`) to Safari.
   - *Fix*: Accept clean short extractions in `pickReaderSource` when `extraction.words >= FEED_FALLBACK_WORDS (40)`, `extraction.words > feedWords`, and `extraction.score >= (Math.min(1, extraction.words / 300) * 0.65)` (`linkDensity <= 0.35`).
3. **Feed-preferring `Accept` header & un-sandboxed Defuddle fetches**: `safe-fetch.ts` sends `Accept: application/rss+xml, ...;q=0.9, text/html;q=0.8` for HTML extraction, and `Defuddle(document, url)` omits `{ useAsync: false }`, triggering global `fetch()` (failing `server/test/article.test.ts:54`).
   - *Fix*: Add optional `accept` override to `safeFetch` (`ACCEPT_HTML = 'text/html, application/xhtml+xml;q=0.9, */*;q=0.8'`) for `article.ts`, and pass `{ useAsync: false }` to `Defuddle`.
4. **YC Blog Ghost `<figcaption>` duplication**: Defuddle puts the full article body inside the hero `<figcaption>` and emits it again (`567` vs `284` words).
   - *Fix*: Seed `ycombinator.com` → `'feed'` in `private.site_rules` and strip `<figcaption>` blocks over 80 words that duplicate body text in `extract()`.
5. **`ReaderScreen` infinite spinner & WebView reload**: `ReaderScreen` spins forever when `useReader` errors/returns `null` or `body === 'browser'` without a URL, and recreating `source={{ html: document, baseUrl: 'about:blank' }}` reloads `WKWebView` when `useArticle` settles on the same feed HTML.
   - *Fix*: Memoize `document` and `source` with `useMemo`, and render a terse `"Couldn't load article"` fallback (plus `"Open in browser"` when `item?.url` exists).

### 4. Repair cross-user & auth security tests before Private Feeds
Several existing tests still pass if their security checks are removed:
- `server/test/security.test.ts`: auth regex matches `function hasSecret(` and only checks once per file; fetch regex misses `const g = fetch`, `self.fetch`, `node:https`, `WebSocket`, `Deno.connect`. Replace with a strict network scan plus behavioral tests calling every `case '/...'` route in `api/index.ts` and `worker/index.ts` with missing/bad credentials (and an anonymous JWT on `/apple-token`).
- `server/test/db/rls.test.ts`: check `TRUNCATE`, assert exact updatable columns on `tags`, `feed_tags`, `collections`, `bookmarks`, `likes`, and verify `pg_policies` owner expressions.
- `server/test/db/library.test.ts`, `prefs.test.ts`, `guest.test.ts`, `import.test.ts`, `suggestions.test.ts`: add cross-user write attempts and extra-user fixtures so dropping any `with check` or `user_id` filter fails tests.

### 5. Refuse private feed URLs first, then ship full Private Feeds
Today `public.feeds` and `public.items` are readable by `anon` and `authenticated`, and `normalizeUrl` preserves query parameters such as `?token=`.

- **Milestone 5 (Refusal)**: Add high-precision `isPrivateFeedUrl(input)` in `server/src/url.ts` (never block public feeds): flag only (a) `user:pass@` URL credentials, (b) known private feed shapes (Substack `/feed/private/`, Patreon `/rss/`, Memberful `*.memberfulcontent.com`, Supercast, Supporting Cast, Glow, Acast `access.acast.com/rss/`, `/private/` path segment), and (c) explicit credential query parameters (`token`, `key`, `auth`, `secret`, `sig`, `signature`, `password`, `passwd`, `pwd`, `apikey`, `api_key`, `access_token`, `private_token`, `auth_token`, `feed_token`, `jwt`) with non-empty values. No generic entropy heuristic or host allowlist. Refuse matches on typed input, redirects, and OPML import (`private_not_supported`).
- **Milestone 6 (Full Private Feeds)**: A private feed is a `public.feeds` row with non-null `owner_id uuid references auth.users(id) on delete cascade`.
  - **Uniqueness**: Replace `unique (url)` with `unique nulls not distinct (url, owner_id)` so two users adding the same private URL get separate rows, items, and fetches while public feeds stay deduplicated.
  - **Access control**: Replace table-wide `select` on `public.feeds` with explicit column grants (hiding `redirect_url`, `last_error`, `etag`, `last_modified`, `content_hash`, etc.). Restrict `feeds`, `items`, `follows`, `bookmarks`, and `likes` RLS to `owner_id is null or owner_id = auth.uid()`. Pass `p_user_id` into `find_feed` and `article_source` (`security definer`). Exclude `owner_id is not null` from `private.explore_feeds`, `claim_untagged_feeds`, `tag-feeds` cron, and `feed_aliases`.
  - **Account deletion & `merge_guest`**: Change `bookmarks_item_id_fkey` and `likes_item_id_fkey` from `on delete restrict` to `on delete no action`. In PostgreSQL, `RESTRICT` checks per row immediately during cascade—breaking `DELETE FROM auth.users` (`23001`) when a user saved items from their own private feed because `feeds` cascades before `bookmarks`/`likes`—while `NO ACTION` still blocks direct `DELETE FROM public.items` (`23503`) and lets `DELETE FROM auth.users` (`deleteUser`, `prune_guests`) cascade atomically. In `merge_guest`, transfer guest private feeds to `auth.uid()`, or remap `follows`, `feed_tags`, `bookmarks`, `likes`, and `reading_state` by `item_key` (moving unmatched saved items) when the account already owns that private URL.
  - **Redirects & pruning**: Skip `directFeedUrl` Substack `/feed` rewrite on private URLs. In `refresh.ts`, suppress `redirect_url` / `move_feed_url` when a public feed redirects to a private-looking URL. Add a daily `prune-private-feeds` cron job deleting unfollowed private feeds with no saved items after 30 days.
  - **Mobile UX**: Show a compact `"Private"` switch inline in Explore only when a URL is entered (no helper copy), render minimal `"Private"` badges on `FeedPreview`, `FeedHeader`, and `FollowsScreen`, and confirm before exporting OPML containing private feeds.

---

## Alternatives Rejected

- **Supabase Storage `avatars` bucket**: Adds bucket setup, Storage RLS, URL refresh, and `delete-account` cleanup, and isn't testable in PGlite. A `256×256` JPEG data URI in `public.profiles.avatar_data` (~15–25 KB, capped at 100 KB) is simpler across UX, DX, and AX.
- **Separate `private_feeds` / `private_items` tables**: Duplicates ingestion, refresh, extraction, timeline, reader, bookmark, and like code paths. Nullable `feeds.owner_id` keeps one code path.
- **Keeping `ON DELETE RESTRICT` on `bookmarks`/`likes` and pre-deleting in `api/delete-account`**: Breaks `prune_guests()` and manual Supabase Dashboard user deletion. `ON DELETE NO ACTION` fixes all delete paths atomically while keeping direct item-delete protection.
- **High-entropy URL heuristics + 30-host allowlist**: Generic token heuristics false-positive on public feeds with UUIDs or opaque IDs on custom domains and create a brittle allowlist. High-precision detection avoids blocking public feeds, and Phase F's `"Private"` switch covers any unusual private URL.
- **Production audit/conversion script (`audit-private-feeds.ts`)**: Nobody is using the database yet and it will be wiped cleanly from the squashed baseline migrations; a one-off migration script would be dead code.
- **Forward migrations instead of editing the 5 baseline files**: Database will be wiped and reset rather than migrated forward.
- **Fixing Marginal Revolution via `site_rules` alone**: Leaves other short-post blogs and short HN essays broken. Fixing `pickReaderSource` + `Accept` + `Defuddle` solves the root causes generally, with `site_rules` as a fast path for known full-text feeds.

---

## Files to Change

| File | Action | Purpose |
| --- | --- | --- |
| `supabase/migrations/20261229000001_init.sql` | change | Drop `'crowd'` from `topic_source` and `'merged'` from `topic_status` |
| `supabase/migrations/20261229000002_tables_and_views.sql` | change | Drop `topics.merged_into`; simplify `profiles`; add `feeds.owner_id`, `feeds_url_owner_key`, `is_private` on `feeds_public`, `owner_id is null` on `explore_feeds`; `NO ACTION` on bookmark/like `item_id` FKs; seed `site_rules` |
| `supabase/migrations/20261229000003_functions.sql` | change | Drop `set_profile`/`username_available`; private-aware `find_feed`, `claim_due_feeds`, `ingest_feed`, `move_feed_url`, `article_source`, `claim_untagged_feeds`, `get_feed`, `get_follows`, `get_timeline`, `search_feeds`, `import_opml`, `merge_guest` |
| `supabase/migrations/20261229000004_rls_and_grants.sql` | change | Own-profile RLS/grants; `feeds` column grants; private-feed RLS on `feeds`, `items`, `follows`, `bookmarks`, `likes` |
| `supabase/migrations/20261229000005_cron.sql` | change | Exclude private feeds in `tag-feeds`; add daily `prune-private-feeds` job |
| `server/src/database.types.ts` & `apps/mobile/src/lib/database.types.ts` | change | Regenerate via `pnpm db:types` (or sync schema types) |
| `server/src/url.ts` | change | Add `isPrivateFeedUrl(input)` |
| `server/src/safe-fetch.ts` | change | Add optional `accept` override (`ACCEPT_HTML`) |
| `server/src/article.ts` | change | Pass `{ useAsync: false }` to Defuddle, use `ACCEPT_HTML`, guard duplicate `<figcaption>`, pass `userId` to `store.source` |
| `server/src/reader-source.ts` | change | Fix `pickReaderSource` for short complete feed posts, forced `feed` mode, and clean short extracted pages |
| `server/src/discover.ts` | change | Skip Substack `/feed` rewrite in `directFeedUrl` when `isPrivateFeedUrl(input)` |
| `server/src/ingest.ts` | change | Milestone 5: refuse private URLs; Milestone 6: full `userId`/`isPrivate` private ingest, redirect check, no aliases for private feeds |
| `server/src/importer.ts` | change | Milestone 5: refuse private URLs; Milestone 6: pass `userId: row.user_id` to `ingestUrl` |
| `server/src/refresh.ts` | change | Prevent public feeds from following/recording redirects to private-looking URLs |
| `server/src/store.ts` & `server/src/types.ts` | change | Pass `userId`/`ownerId` through `FeedStore` & `ArticleStore`; expose `owner_id` on `DueFeed` and `is_private` on `AddFeedResponse` |
| `supabase/functions/api/index.ts` | change | Handle `private` option in `/add-feed`, pass `userId`, return `is_private`, never log URLs |
| `apps/mobile/specs/NativeDevice.ts` & `apps/mobile/ios/BetterRSS/RCTNativeDevice.mm` | change | Add `pickAvatar()` using `PHPickerViewController` + 256×256 JPEG data URI |
| `apps/mobile/src/screens/SetProfileScreen.tsx` & `apps/mobile/src/auth/pending.ts` | delete | Remove post-signup username gate and transient name holder |
| `apps/mobile/src/screens/ProfileSettingsScreen.tsx` | new | Private Settings screen for preferred name and profile photo |
| `apps/mobile/src/data/profile.ts`, `Avatar.tsx`, `ProfileScreen.tsx`, `navigation.tsx`, `AuthScreen.tsx`, `CodeScreen.tsx`, `AuthParts.tsx`, `account.ts` | change | Switch to private preferred name + photo + email header; drop `useUsernameGate` |
| `apps/mobile/src/screens/ReaderScreen.tsx` | change | Memoize WebView `document`/`source`; add error/missing-item fallback instead of infinite spinner |
| `apps/mobile/src/screens/ExploreScreen.tsx`, `data/add-feed.ts`, `FeedPreview.tsx`, `FeedHeader.tsx`, `FollowsScreen.tsx`, `SearchResults.tsx`, `lib/api.ts` | change | `"Private"` toggle, `"Private"` badges, OPML export confirmation for private feeds |
| `apps/web/privacy/index.html` & `apps/web/delete/index.html` | change | Replace username wording with optional preferred name & profile photo |
| `server/test/**` | test | Repair security/cross-user tests; update topic/profile/reader/ingest/refresh tests; add `server/test/db/private-feeds.test.ts` |
| `docs/03-scope.md` | tick | Tick all 6 Phase 2 items as each completes |

---

## Code Snippets for Non-Obvious Parts

### 1. Short-post & clean-extraction `pickReaderSource` (`server/src/reader-source.ts`)
```ts
const SHORT_EXTRACT_MIN_QUALITY = 0.65; // linkDensity <= 0.35
const COMPLETE_SHORT_FEED_MIN_WORDS = 10;

export function pickReaderSource(mode: SiteMode, feedWords: number, extraction: ExtractionSummary | null): ReaderSource {
  if (mode === 'browser') return 'browser';
  if (mode === 'feed') return feedWords > 0 ? 'feed' : 'browser';
  if (feedWords >= READER_MIN_WORDS) return 'feed';
  if (mode === 'auto' && extraction?.ok) {
    const cleanShort =
      extraction.words >= FEED_FALLBACK_WORDS &&
      extraction.score >= (Math.min(1, extraction.words / 300) * SHORT_EXTRACT_MIN_QUALITY);
    if (extraction.words > feedWords && (extraction.score >= EXTRACT_MIN_SCORE || cleanShort)) {
      return 'extracted';
    }
    if (feedWords >= COMPLETE_SHORT_FEED_MIN_WORDS && extraction.words <= feedWords * 1.25) {
      return 'feed';
    }
  }
  return feedWords >= FEED_FALLBACK_WORDS ? 'feed' : 'browser';
}
```

### 2. Private URL detector (`server/src/url.ts`)
High-precision only—no generic entropy heuristic or host allowlist so public feeds are never blocked:
```ts
const CREDENTIAL_PARAM =
  /^(token|key|auth|secret|sig|signature|password|passwd|pwd|apikey|api_key|access_token|private_token|auth_token|feed_token|jwt)$/i;

export function isPrivateFeedUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return false;
  }
  if (url.username || url.password) return true;

  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();

  // Known private feed URL shapes
  if (host.endsWith('.substack.com') && path.includes('/feed/private/')) return true;
  if ((host === 'patreon.com' || host.endsWith('.patreon.com')) && path.startsWith('/rss/')) return true;
  if (host.endsWith('.memberfulcontent.com') || host.endsWith('.supportingcast.fm')) return true;
  if ((host === 'feeds.supercast.com' || host.endsWith('.supercast.com')) && path.startsWith('/feeds/')) return true;
  if (host === 'feeds.glow.fm' || (host === 'access.acast.com' && path.startsWith('/rss/'))) return true;
  if (/\/private(\/|$)/.test(path)) return true;

  // Explicit credential query parameter names
  for (const [key, value] of url.searchParams) {
    if (CREDENTIAL_PARAM.test(key) && value.trim().length > 0) return true;
  }
  return false;
}
```

### 3. Private feed ownership transfer & duplicate URL remap in `merge_guest` (`20261229000003_functions.sql`)
```sql
  -- Transfer or merge guest's private feeds before copying follows/tags/saves/reading_state.
  for v_gfeed in
    select id, url from public.feeds where owner_id = v_guest
  loop
    select id into v_afeed from public.feeds
    where owner_id = auth.uid() and url = v_gfeed.url and merged_into is null;

    if v_afeed is null then
      update public.feeds set owner_id = auth.uid() where id = v_gfeed.id;
    else
      -- Move guest's saved items whose item_key does not exist on the account's copy.
      update public.items gi
      set feed_id = v_afeed
      where gi.feed_id = v_gfeed.id
        and (exists (select 1 from public.bookmarks b where b.user_id = v_guest and b.item_id = gi.id)
             or exists (select 1 from public.likes l where l.user_id = v_guest and l.item_id = gi.id))
        and not exists (
          select 1 from public.items ai where ai.feed_id = v_afeed and ai.item_key = gi.item_key
        );

      -- Remap guest bookmarks/likes on overlapping item_keys to account's item IDs.
      insert into public.bookmarks (user_id, item_id, created_at, collection_id)
      select auth.uid(), ai.id, b.created_at, a.id
      from public.bookmarks b
      join public.items gi on gi.id = b.item_id and gi.feed_id = v_gfeed.id
      join public.items ai on ai.feed_id = v_afeed and ai.item_key = gi.item_key
      left join public.collections g on g.id = b.collection_id
      left join public.collections a on a.user_id = auth.uid() and lower(a.name) = lower(g.name)
      where b.user_id = v_guest
      on conflict do nothing;
      delete from public.bookmarks b
      using public.items gi
      where b.user_id = v_guest and b.item_id = gi.id and gi.feed_id = v_gfeed.id;

      insert into public.likes (user_id, item_id, created_at)
      select auth.uid(), ai.id, l.created_at
      from public.likes l
      join public.items gi on gi.id = l.item_id and gi.feed_id = v_gfeed.id
      join public.items ai on ai.feed_id = v_afeed and ai.item_key = gi.item_key
      where l.user_id = v_guest
      on conflict do nothing;
      delete from public.likes l
      using public.items gi
      where l.user_id = v_guest and l.item_id = gi.id and gi.feed_id = v_gfeed.id;

      -- Remap guest follow, feed_tags, and per-feed reading_state to v_afeed.
      update public.follows set feed_id = v_afeed
      where user_id = v_guest and feed_id = v_gfeed.id
        and not exists (select 1 from public.follows w where w.user_id = v_guest and w.feed_id = v_afeed);
      update public.reading_state set timeline = 'page:' || v_afeed::text
      where user_id = v_guest and timeline = 'page:' || v_gfeed.id::text
        and not exists (select 1 from public.reading_state r where r.user_id = v_guest and r.timeline = 'page:' || v_afeed::text);

      delete from public.feeds where id = v_gfeed.id;
    end if;
  end loop;
```
*(Note: Create `tags` and `collections` for `auth.uid()` BEFORE this loop so collection mapping on remapped bookmarks resolves cleanly, and copy `feed_tags` for `v_gfeed` -> `v_afeed` before deleting `v_gfeed`.)*

---

## Verification

### Automated Checks
- `pnpm typecheck` (Node `server`, Mobile `tsc --noEmit`, Deno Edge Functions `deno check`)
- `pnpm test` (all unit tests + PGlite DB tests, including repaired security/RLS tests and `server/test/db/private-feeds.test.ts`)
- `pnpm db:types` (after resetting local Supabase with the updated baseline migrations, followed by `pnpm typecheck`)

### Success State (from `01-goal.md` + Phase 2 criteria)
- [ ] Fresh install shows starter items with no sign-up and creates an anonymous user.
- [ ] Pasting `https://www.theverge.com` shows a preview card; following adds a row to `follows` and loads items.
- [ ] Signing up via Apple, Google, or email closes the Auth modal immediately with no `SetProfile` gate; tapping the Profile header (avatar, optional name, email) opens `ProfileSettings` to edit name and pick/remove a photo.
- [ ] Opening short and long posts on Marginal Revolution, YC Blog, and Hacker News loads reliably in Reader (no broken Safari kicks on short complete MR posts, no doubled YC text, no infinite spinner, no Defuddle global fetches).
- [ ] Bookmarking an item into a new collection works offline in Reader.
- [ ] Signing in as a guest with public + private follows/saves to an existing account merges everything cleanly (including overlapping private URLs) and burns the merge token; deleting an account with saved private-feed items succeeds cleanly.
- [ ] A second user and `anon` cannot read, follow, save, search, or extract another user's private feed or items; private feeds never reach Explore, topics, or the classifier.

---

## Risks

1. **False negatives vs. false positives in `isPrivateFeedUrl`**: Blocking a legitimate public feed hurts UX far more than missing an obscure custom-domain private URL.
   - *Mitigation*: `isPrivateFeedUrl` checks only unambiguous signals (embedded credentials, known private feed shapes, explicit credential query params) so public feeds with opaque IDs or UUIDs are never blocked. In Phase F, users can explicitly toggle `"Private"` on any unusual custom-domain private URL.
2. **Postgres `UNIQUE NULLS NOT DISTINCT` & `ON CONFLICT (url, owner_id)` in PGlite + Supabase PG 17**: Both run Postgres 17, which supports `UNIQUE NULLS NOT DISTINCT`, so `on conflict (url, owner_id)` matches both public (`owner_id IS NULL`) and private (`owner_id = uuid`) rows.
   - *Mitigation*: Tested directly in PGlite via `ingest.test.ts` and `private-feeds.test.ts`.
3. **Account deletion cascade ordering**: Switching `bookmarks`/`likes` `item_id` FKs from `ON DELETE RESTRICT` to `ON DELETE NO ACTION` changes direct `DELETE FROM public.items` error code from `23001` to `23503`.
   - *Mitigation*: Update the assertion in `library.test.ts` and add explicit tests proving both (a) direct `DELETE FROM public.items` is still rejected when saved and (b) `DELETE FROM auth.users` succeeds when the user saved items from their own private feed.
4. **Native iOS `PHPickerViewController` requires Xcode/Pod codegen rebuild**: JS-only Metro reload won't register the new `pickAvatar` TurboModule method until iOS is rebuilt.
   - *Mitigation*: Keep `NativeDevice.ts` and `RCTNativeDevice.mm` strictly typed, verify `pnpm typecheck`, and rebuild iOS via Xcode / `pod install` during manual verification.

---

## Phases & Task Cards

### Phase A: TypeScript Verification & Unused Topic States
- [x] Task A.1 — Verify mobile TS `5.9.3` alignment and cut `crowd`, `merged`, and `topics.merged_into`

### Phase B: Simplify Profiles to Private Preferred Name & Photo
- [x] Task B.1 — Update `public.profiles` schema, drop `set_profile`/`username_available`, and update RLS & DB tests
- [x] Task B.2 — Add `pickAvatar()` (`PHPickerViewController` + 256×256 JPEG data URI) to `NativeDevice`
- [x] Task B.3 — Add `ProfileSettingsScreen`, update `data/profile.ts` and `Avatar.tsx`
- [x] Task B.4 — Update `ProfileScreen`, `navigation.tsx`, auth screens, and remove `SetProfileScreen` & `pending.ts`
- [x] Task B.5 — Update `apps/web` privacy and delete pages to drop username wording

### Phase C: In-App Reader Reliability (Marginal Revolution, YC Blog & Hacker News)
- [x] Task C.1 — Fix `safeFetch` HTML `Accept` header, Defuddle `{ useAsync: false }` + `<figcaption>` guard, and `pickReaderSource`
- [x] Task C.2 — Seed `private.site_rules` for `marginalrevolution.com` & `ycombinator.com` and fix `ReaderScreen` error/reload bugs

### Phase D: Repair Cross-User & Auth Security Tests
- [x] Task D.1 — Rewrite `server/test/security.test.ts` with behavioral Edge Function auth checks and strict network scan
- [x] Task D.2 — Strengthen cross-user write & isolation coverage in `rls`, `library`, `prefs`, `guest`, `import`, and `suggestions` DB tests

### Phase E: Refuse Private Feed URLs for Now (Standalone Milestone)
- [x] Task E.1 — Add high-precision `isPrivateFeedUrl()` in `server/src/url.ts` with unit tests
- [x] Task E.2 — Refuse private URLs in `ingest.ts`, `importer.ts`, `api/index.ts`, and mobile UI

### Phase F: Full Private Feeds
- [x] Task F.1 — Add `feeds.owner_id`, `feeds_url_owner_key`, `NO ACTION` save FKs, column grants, private RLS, and `prune-private-feeds` cron
- [x] Task F.2 — Make SQL RPCs private-aware (`find_feed`, `claim_due_feeds`, `ingest_feed`, `move_feed_url`, `article_source`, `claim_untagged_feeds`, `get_feed`, `get_follows`, `get_timeline`, `search_feeds`, `import_opml`, `merge_guest`)
- [x] Task F.3 — Wire private feeds through `discover.ts`, `ingest.ts`, `importer.ts`, `refresh.ts`, `article.ts`, `store.ts`, and `api/index.ts`
- [x] Task F.4 — Add mobile `"Private"` toggle, `"Private"` badges, and OPML export confirmation
- [x] Task F.5 — Add comprehensive `server/test/db/private-feeds.test.ts`, regenerate DB types, and tick `docs/03-scope.md`

---

## Task 06-phase-2-plan.md · A.1
- Goal: Confirm mobile TypeScript `5.9.3` alignment and remove unused `crowd` topic source, `merged` topic status, and `topics.merged_into`.
- Files: `supabase/migrations/20261229000001_init.sql` (change), `supabase/migrations/20261229000002_tables_and_views.sql` (change), `server/test/db/topics.test.ts` (test), `docs/03-scope.md` (tick)
- Size: ~15 lines outside tests
- Steps:
  1. In `supabase/migrations/20261229000001_init.sql`, change `public.topic_source` to `enum ('ai', 'admin')` and `public.topic_status` to `enum ('proposed', 'active', 'rejected')`.
  2. In `supabase/migrations/20261229000002_tables_and_views.sql`, remove `merged_into` and `topics_merged_into_fkey` from `public.topics`, and replace `coalesce(t.merged_into, t.id)` with `ft.topic_id` in `private.feed_topic_weights`.
  3. Update `server/test/db/topics.test.ts`: remove `folds a merged topic into its target` and add tests confirming `'crowd'` and `'merged'` fail with `22P02` while `'rejected'` stays hidden.
  4. Tick **Cut unused topic states** and **Align mobile TypeScript version** in `docs/03-scope.md`.
- Check: `pnpm typecheck && pnpm test server/test/db/topics.test.ts server/test/db/explore.test.ts server/test/db/rls.test.ts`
- Done when: Enums and views no longer include `crowd`, `merged`, or `topics.merged_into`, and tests + typecheck pass.
- Out of scope: `public.feeds.merged_into`, regenerating `database.types.ts` (done once all schema edits land in F.5). Don't push.

## Task 06-phase-2-plan.md · B.1
- Goal: Replace `public.profiles(username, nickname)` and its RPCs with private `preferred_name` + `avatar_data` columns and direct own-row RLS for accounts.
- Files: `supabase/migrations/20261229000002_tables_and_views.sql` (change), `supabase/migrations/20261229000003_functions.sql` (change), `supabase/migrations/20261229000004_rls_and_grants.sql` (change), `server/test/db/library.test.ts` (test), `server/test/db/guest.test.ts` (test), `server/test/db/rls.test.ts` (test)
- Size: ~45 lines outside tests
- Steps:
  1. In `20261229000002_tables_and_views.sql`, update `public.profiles` to `(user_id, preferred_name, avatar_data, created_at, updated_at)` with the length and `data:image/(jpeg|png|webp);base64,` checks.
  2. In `20261229000003_functions.sql`, remove `set_profile(text, text)` and `username_available(text)`.
  3. In `20261229000004_rls_and_grants.sql`, update `"own profile"` policy to `for all to authenticated` with `is_anonymous = false` in `with check`, grant `select, insert, update, delete on public.profiles to authenticated`, and remove `set_profile`/`username_available` from function grants.
  4. Update `library.test.ts`, `guest.test.ts`, and `rls.test.ts` (including allowlists) for the new `profiles` schema and policies.
- Check: `pnpm test server/test/db/library.test.ts server/test/db/guest.test.ts server/test/db/rls.test.ts`
- Done when: Guests cannot write `profiles`, accounts can read/upsert/delete only their own `preferred_name` and valid `avatar_data`, and `auth.users` deletion cascades cleanly.
- Out of scope: Mobile UI edits, `database.types.ts` (sync mobile types in B.3/F.5). Don't push.

## Task 06-phase-2-plan.md · B.2
- Goal: Add native iOS photo picking (`pickAvatar`) returning a center-cropped `256×256` JPEG data URI to the `NativeDevice` TurboModule.
- Files: `apps/mobile/specs/NativeDevice.ts` (change), `apps/mobile/ios/BetterRSS/RCTNativeDevice.mm` (change)
- Size: ~75 lines outside tests
- Steps:
  1. Add `pickAvatar(): Promise<string | null>;` to `Spec` in `apps/mobile/specs/NativeDevice.ts`.
  2. In `RCTNativeDevice.mm`, import `<PhotosUI/PhotosUI.h>`, conform to `PHPickerViewControllerDelegate`, present a single-image `PHPickerViewController`, center-crop and render the selected `UIImage` to `256×256`, encode as JPEG (`0.75`), and resolve with `"data:image/jpeg;base64,..."` (or `[NSNull null]` on cancel/error).
  3. Verify `pnpm typecheck`.
- Check: `pnpm typecheck`
- Done when: `NativeDevice.pickAvatar()` is declared in the TurboModule spec and implemented in `RCTNativeDevice.mm` without requiring Photo Library permissions.
- Out of scope: Editing `Info.plist`, adding npm packages, UI wiring. Don't push.

## Task 06-phase-2-plan.md · B.3
- Goal: Add `ProfileSettingsScreen` and update `data/profile.ts` and `Avatar.tsx` to read and write `preferred_name` and `avatar_data`.
- Files: `apps/mobile/src/data/profile.ts` (change), `apps/mobile/src/components/Avatar.tsx` (change), `apps/mobile/src/screens/ProfileSettingsScreen.tsx` (new), `apps/mobile/src/lib/database.types.ts` (change — profiles table types)
- Size: ~95 lines outside tests
- Steps:
  1. Update `profiles` row/insert/update types in `apps/mobile/src/lib/database.types.ts` (and `server/src/database.types.ts`) to match the new columns.
  2. In `apps/mobile/src/data/profile.ts`, query `preferred_name, avatar_data` and export `useSaveProfile()` upserting `{ preferred_name, avatar_data, updated_at }` to `public.profiles` and updating `profileKey`.
  3. In `apps/mobile/src/components/Avatar.tsx`, prioritize `profile?.avatar_data` → Google provider picture → `initialsOf(profile?.preferred_name) ?? initialsOf(user.email)` → person icon.
  4. Create `apps/mobile/src/screens/ProfileSettingsScreen.tsx` with a minimal, helper-text-free layout: tappable Avatar preview (`NativeDevice.pickAvatar()`, with a `"Remove"` button only when a photo is set), a single `"Name"` input (placeholder `"Name"`, no helper text or secondary captions), and a `"Save"` button.
- Check: `pnpm typecheck`
- Done when: `ProfileSettingsScreen`, `useProfile`/`useSaveProfile`, and `Avatar` compile cleanly with no username references.
- Out of scope: Wiring navigation or deleting `SetProfileScreen` (done in B.4). Don't push.

## Task 06-phase-2-plan.md · B.4
- Goal: Replace `@username` display with email + preferred name in `ProfileScreen`, wire `ProfileSettings`, remove `useUsernameGate`, and delete `SetProfileScreen` & `pending.ts`.
- Files: `apps/mobile/src/screens/ProfileScreen.tsx` (change), `apps/mobile/src/navigation.tsx` (change), `apps/mobile/src/screens/AuthScreen.tsx` (change), `apps/mobile/src/screens/CodeScreen.tsx` (change), `apps/mobile/src/components/AuthParts.tsx` (change), `apps/mobile/src/auth/account.ts` (change), `apps/mobile/src/screens/SetProfileScreen.tsx` (delete), `apps/mobile/src/auth/pending.ts` (delete)
- Size: ~55 lines changed (mostly deletions/mechanical route removal)
- Steps:
  1. In `ProfileScreen.tsx`, turn the account header into a clean pressable Apple-Settings-style profile card (Avatar, `profile?.preferred_name` if set, `user.email`, and `›`) navigating directly to `ProfileSettings`—no redundant `"Profile settings"` row.
  2. In `navigation.tsx`, add `ProfileSettings` to `RootStackParams` and `Stack.Navigator`, remove `SetProfile` from `AuthParams`/`AuthScreens`, and remove `useUsernameGate()`.
  3. In `AuthScreen.tsx` and `CodeScreen.tsx`, close the Auth modal (`navigation.getParent()?.goBack()`) on both `signed_up` and `logged_in`.
  4. In `account.ts` and `AuthParts.tsx`, drop `pending.setName`; when `continueWithProvider` returns `'signed_up'` with `credential.fullName`, best-effort seed `preferred_name` in `public.profiles` (`ignoreDuplicates: true`).
  5. Delete `SetProfileScreen.tsx` and `pending.ts`.
- Check: `pnpm typecheck && pnpm test`
- Done when: No references to `SetProfile`, `username_available`, `set_profile`, or `pending` remain in `apps/mobile/src`, and all checks pass.
- Out of scope: Website HTML copy (done in B.5). Don't push.

## Task 06-phase-2-plan.md · B.5
- Goal: Update website privacy and account-deletion pages to reflect private preferred name and profile photo instead of usernames.
- Files: `apps/web/privacy/index.html` (change), `apps/web/delete/index.html` (change), `docs/03-scope.md` (tick)
- Size: ~6 lines outside tests
- Steps:
  1. In `apps/web/privacy/index.html`, replace `"your username and nickname"` with `"your preferred name and profile photo if you add them"`.
  2. In `apps/web/delete/index.html`, replace `"your username"` with `"your preferred name and profile photo"`.
  3. Tick **Simplify profiles to private preferred name & photo** in `docs/03-scope.md`.
- Check: `! git grep -n "username" -- apps/mobile/src apps/web server/src supabase/migrations`
- Done when: No stale public-username copy remains across app, server, migrations, or web.
- Out of scope: Other website pages. Don't push.

## Task 06-phase-2-plan.md · C.1
- Goal: Fix server-side Reader extraction and source selection for short complete posts (Marginal Revolution), clean short web articles (Hacker News), Defuddle async fetches (`useAsync: false`), HTML `Accept` header, and Ghost `<figcaption>` body duplication (YC Blog).
- Files: `server/src/safe-fetch.ts` (change), `server/src/article.ts` (change), `server/src/reader-source.ts` (change), `server/test/article.test.ts` (test)
- Size: ~55 lines outside tests
- Steps:
  1. In `server/src/safe-fetch.ts`, export `ACCEPT_HTML = 'text/html, application/xhtml+xml;q=0.9, */*;q=0.8'` and add optional `accept?: string` to `Validators` so callers can override the default feed-preferring `Accept` header.
  2. In `server/src/article.ts`, pass `{ accept: ACCEPT_HTML }` to `fetcher(url, { accept: ACCEPT_HTML })`, pass `{ useAsync: false }` to `Defuddle(document, url, { useAsync: false })`, and strip abnormally long `<figcaption>` blocks (> 80 words) that duplicate body paragraphs.
  3. In `server/src/reader-source.ts`, update `pickReaderSource` per Code Snippet #1 (honor `mode === 'feed'` for any non-empty feed text; accept clean short extractions ≥ 40 words with `linkDensity <= 0.35`; return `'feed'` when `feedWords >= 10` and `extraction.words <= feedWords * 1.25`).
  4. In `server/test/article.test.ts`, confirm `makes no global fetch for an x.com status page` now passes, and add tests for short complete feed posts (MR 34-word post), clean short HN extractions (90 words), high-link-density fallback to browser, forced `feed` mode, Ghost `<figcaption>` deduplication, and `ACCEPT_HTML`.
- Check: `pnpm typecheck && pnpm test server/test/article.test.ts server/test/safe-fetch.test.ts`
- Done when: All 690+ tests pass (including `x.com` zero-fetch) and new MR/YC/HN extraction cases pass.
- Out of scope: Database `site_rules` or mobile `ReaderScreen` (done in C.2). Don't push.

## Task 06-phase-2-plan.md · C.2
- Goal: Seed `private.site_rules` for `marginalrevolution.com` and `ycombinator.com` and fix `ReaderScreen` infinite-spinner and redundant WebView reload bugs.
- Files: `supabase/migrations/20261229000002_tables_and_views.sql` (change), `apps/mobile/src/screens/ReaderScreen.tsx` (change), `server/test/db/reader.test.ts` (test), `docs/03-scope.md` (tick)
- Size: ~45 lines outside tests
- Steps:
  1. In `20261229000002_tables_and_views.sql`, seed `private.site_rules` entries for `'marginalrevolution.com'` (`'feed'`) and `'ycombinator.com'` (`'feed'`), and ensure `server/test/db/harness.ts` / `reader.test.ts` remain clean.
  2. In `apps/mobile/src/screens/ReaderScreen.tsx`, memoize `document` and `webViewSource` with `useMemo` so `WKWebView` does not flash/reload when `useArticle` settles with identical feed HTML, and replace infinite spinner on `reader.isError`, `reader.isSuccess && !item`, or `body === 'browser' && !item?.url` with a terse `"Couldn't load article"` state (plus an `"Open in browser"` action when `item?.url` is available, no explanatory paragraph).
  3. Add a test in `reader.test.ts` verifying `site_rules` seed / `'feed'` mode lookup.
  4. Tick **Investigate & fix in-app Reader loading failures** in `docs/03-scope.md`.
- Check: `pnpm typecheck && pnpm test`
- Done when: `ReaderScreen` never hangs on missing/errored items or reloads unnecessarily, `site_rules` are seeded, and all checks pass.
- Out of scope: Changing Reader appearance settings or CSP. Don't push.

## Task 06-phase-2-plan.md · D.1
- Goal: Replace regex-only Edge Function auth and leaky fetch checks in `server/test/security.test.ts` with behavioral auth tests and a strict network scan.
- Files: `server/test/security.test.ts` (test)
- Size: ~70 lines (test only)
- Steps:
  1. Tighten the network-access scan to catch `fetch` references, `node:http`/`https`/`http2`/`net`/`tls`/`undici`, `WebSocket`, and `Deno.connect`, asserting exact equality with `FETCH_ALLOWLIST`.
  2. Import `supabase/functions/api/index.ts` and `supabase/functions/worker/index.ts` with mocked `Deno.env` and `globalThis.fetch` (plus a `jose` module resolve hook), extract every `case '/...'` route, verify missing and wrong credentials return `401` with no unexpected outbound requests, and verify `/apple-token` returns `401` for an anonymous guest JWT.
- Check: `pnpm typecheck && pnpm test server/test/security.test.ts`
- Done when: Removing any route's auth check or the `is_anonymous` check on `/apple-token` causes `security.test.ts` to fail.
- Out of scope: Editing Edge Function production code. Don't push.

## Task 06-phase-2-plan.md · D.2
- Goal: Close cross-user write and multi-user isolation test gaps across `rls`, `library`, `prefs`, `guest`, `import`, and `suggestions` DB tests.
- Files: `server/test/db/rls.test.ts` (test), `server/test/db/library.test.ts` (test), `server/test/db/prefs.test.ts` (test), `server/test/db/guest.test.ts` (test), `server/test/db/import.test.ts` (test), `server/test/db/suggestions.test.ts` (test)
- Size: ~90 lines (tests only)
- Steps:
  1. `rls.test.ts`: include `TRUNCATE` in write-privilege checks, add a catalog assertion for exact updatable columns on `tags`, `feed_tags`, `collections`, `bookmarks`, `likes`, and verify `pg_policies` owner filters on user tables.
  2. `library.test.ts`: add a table-driven `writes for another user` block across `bookmarks`, `likes`, `tags`, `collections`, and `feed_tags` proving user B cannot insert with `user_id = A` (`42501`) and cannot read A's rows.
  3. `prefs.test.ts`: assert user B's `UPDATE` changes 0 rows and `INSERT` with `user_id = A` fails (`42501`).
  4. `guest.test.ts`: add a third user (`OTHER`) with data across all 9 merged tables and assert `merge_guest` never touches or copies `OTHER`'s rows.
  5. `import.test.ts`: add a second user (`OTHER`) in `private.import_queue` and verify `get_import_status()` and `dismiss_import_report()` are isolated per user.
  6. `suggestions.test.ts`: add another user with 3+ follows so `inline_suggestions()` fails if its `auth.uid()` filter is removed.
- Check: `pnpm typecheck && pnpm test server/test/db/*.test.ts`
- Done when: All cross-user security tests pass and fail whenever their corresponding RLS or `user_id` guard is removed.
- Out of scope: Private feed schema changes (Phase F). Don't push.

## Task 06-phase-2-plan.md · E.1
- Goal: Implement high-precision `isPrivateFeedUrl(input)` in `server/src/url.ts` that detects unambiguous credentialed/private feed URLs without blocking public feeds.
- Files: `server/src/url.ts` (change), `server/test/url-security.test.ts` (test)
- Size: ~30 lines outside tests
- Steps:
  1. Add `isPrivateFeedUrl(input)` to `server/src/url.ts` (Code Snippet #2 — embedded credentials, known private feed shapes, and explicit credential query parameters only).
  2. Add unit tests in `server/test/url-security.test.ts` covering true positives (Substack `/feed/private/`, Patreon `/rss/`, Memberful, Supercast, Supporting Cast, Glow, Acast private, `/private/` path segment, `?token=`, `?key=`, `?auth=`, `?secret=`, `?sig=`, `?password=`, `?jwt=`, `https://user:pass@host/feed`) and true negatives (public feeds with UUID or hex IDs on arbitrary custom domains, YouTube channel/playlist, Simplecast, Megaphone, Substack public `/feed`, Reddit, GitHub, Marginal Revolution with `utm_*`, YC Blog, HN, NYT, Verge).
- Check: `pnpm typecheck && pnpm test server/test/url-security.test.ts`
- Done when: `isPrivateFeedUrl` flags unambiguous private feed URLs and never false-positives on public feeds with opaque IDs or UUIDs.
- Out of scope: Wiring refusal into `ingest.ts` or `api/index.ts` (done in E.2). Don't push.

## Task 06-phase-2-plan.md · E.2
- Goal: Refuse private-looking feed URLs on add and OPML import until full private feeds ship (standalone committable milestone).
- Files: `server/src/ingest.ts` (change), `server/src/types.ts` (change), `supabase/functions/api/index.ts` (change), `apps/mobile/src/lib/api.ts` (change), `apps/mobile/src/components/SearchResults.tsx` (change), `server/test/ingest.test.ts` (test), `server/test/importer.test.ts` (test), `docs/03-scope.md` (tick)
- Size: ~40 lines outside tests
- Steps:
  1. In `server/src/ingest.ts`, check `isPrivateFeedUrl(input)` and `isPrivateFeedUrl(typed)` before lookup/fetch AND check every URL in `found.res.visited`, `found.res.url`, and `found.res.canonicalUrl` after `discover()`; if any match, return `{ result: 'error', reason: 'private_not_supported' }` without saving or logging the URL. (Because `importer.ts` calls `ingestUrl`, OPML imports also refuse private URLs.)
  2. Add `'private_not_supported'` to `AddFeedResponse` error reasons in `server/src/types.ts`, `supabase/functions/api/index.ts`, and `apps/mobile/src/lib/api.ts`, displaying `"Private feeds aren't supported yet."` in `SearchResults.tsx`.
  3. Add tests in `ingest.test.ts` and `importer.test.ts` verifying typed private URLs, redirect-to-private URLs, and OPML-imported private URLs are refused and never saved.
  4. Tick **Refuse private feed URLs for now** in `docs/03-scope.md` (database will be wiped cleanly rather than audited).
- Check: `pnpm typecheck && pnpm test`
- Done when: Private feed URLs cannot be added or imported into the public catalog, and all checks pass.
- Out of scope: Full private feeds schema (Phase F). Don't push.

## Task 06-phase-2-plan.md · F.1
- Goal: Add `feeds.owner_id`, `(url, owner_id)` uniqueness, `NO ACTION` save FKs, `feeds` column grants, private-feed RLS policies, and the `prune-private-feeds` cron job.
- Files: `supabase/migrations/20261229000002_tables_and_views.sql` (change), `supabase/migrations/20261229000004_rls_and_grants.sql` (change), `supabase/migrations/20261229000005_cron.sql` (change), `server/test/db/rls.test.ts` (test), `server/test/db/library.test.ts` (test)
- Size: ~75 lines outside tests
- Steps:
  1. In `20261229000002_tables_and_views.sql`, add `owner_id uuid references auth.users(id) on delete cascade` to `public.feeds`, replace `feeds_url_key` with `constraint feeds_url_owner_key unique nulls not distinct (url, owner_id)`, add `feeds_owner` index, add `and owner_id is null` to `feeds_untagged` and `private.explore_feeds`, expose `(owner_id is not null) as is_private` on `public.feeds_public`, and change `bookmarks_item_id_fkey` & `likes_item_id_fkey` to `on delete no action`.
  2. In `20261229000004_rls_and_grants.sql`, replace table-wide `select` on `public.feeds` with explicit column grants (excluding `redirect_url`, `last_error`, `etag`, `last_modified`, `content_hash`, etc.), and update RLS policies on `feeds`, `items`, `follows`, `bookmarks`, and `likes` so private feeds/items are only readable/followable/saveable by their owner.
  3. In `20261229000005_cron.sql`, add `and f.owner_id is null` to `tag-feeds` and schedule daily `prune-private-feeds`.
  4. Update `rls.test.ts` (assert allowed `feeds` columns and private-row hiding) and `library.test.ts` (update direct item-delete FK error code check to `23503`).
- Check: `pnpm test server/test/db/rls.test.ts server/test/db/library.test.ts server/test/db/explore.test.ts`
- Done when: `feeds` column grants and private RLS are enforced in Postgres and existing DB tests pass.
- Out of scope: Updating stored functions (done in F.2). Don't push.

## Task 06-phase-2-plan.md · F.2
- Goal: Update all stored functions for owner-scoped private feeds, including `find_feed`, `ingest_feed`, `move_feed_url`, `article_source`, `claim_untagged_feeds`, `get_feed`/`get_follows`, `import_opml`, and `merge_guest`.
- Files: `supabase/migrations/20261229000003_functions.sql` (change), `server/test/db/pglite-store.ts` (test), `server/test/db/reader.test.ts` (test), `server/test/db/ingest.test.ts` (test)
- Size: ~100 lines outside tests
- Steps:
  1. Update `get_feed` and `get_follows` to return `is_private boolean`; add `and f.owner_id is null` to starter branch in `get_timeline` and defense-in-depth owner filter in `search_feeds`.
  2. Update `find_feed(p_url text, p_user_id uuid default null)` and `claim_due_feeds` to return `owner_id`; match caller's private row first, then public row (aliases only for public rows), never another user's private row.
  3. Update `ingest_feed(..., p_owner_id uuid default null)` to insert `owner_id`, use `on conflict (url, owner_id) do update`, and skip `feed_aliases` when `owner_id is not null`.
  4. Update `move_feed_url` to merge only rows with the same `owner_id` (`is not distinct from`) and skip `feed_aliases` for private feeds.
  5. Update `article_source(p_item_id bigint, p_user_id uuid)` to filter `(f.owner_id is null or f.owner_id = p_user_id)`, `claim_untagged_feeds` to filter `f.owner_id is null`, and `import_opml` to call `find_feed(r.url, v_user)`.
  6. Update `merge_guest` per Code Snippet #3 to transfer private feeds and remap overlapping URLs/items cleanly.
  7. Update `pglite-store.ts`, `reader.test.ts`, and `ingest.test.ts` for the new parameter signatures.
- Check: `pnpm test server/test/db/*.test.ts`
- Done when: All SQL functions enforce private-feed ownership and all DB tests pass.
- Out of scope: TypeScript server/Edge Function wiring (done in F.3). Don't push.

## Task 06-phase-2-plan.md · F.3
- Goal: Wire private-feed ownership, redirect detection, and `article_source` caller checks through `server/src` and `supabase/functions/api/index.ts`.
- Files: `server/src/discover.ts` (change), `server/src/ingest.ts` (change), `server/src/importer.ts` (change), `server/src/refresh.ts` (change), `server/src/article.ts` (change), `server/src/store.ts` (change), `server/src/types.ts` (change), `supabase/functions/api/index.ts` (change), `server/test/ingest.test.ts` (test), `server/test/importer.test.ts` (test), `server/test/refresh.test.ts` (test), `server/test/article.test.ts` (test)
- Size: ~95 lines outside tests
- Steps:
  1. `discover.ts`: skip the `*.substack.com -> /feed` rewrite in `directFeedUrl` when `isPrivateFeedUrl(input)` is true.
  2. `store.ts` & `types.ts`: add `owner_id: string | null` to `DueFeed`, pass `userId` in `FeedStore.find(url, userId)` & `ArticleStore.source(itemId, userId)`, pass `ownerId` in `FeedStore.save`, add `is_private: boolean` to `AddFeedResponse['feed']`, and remove `'private_not_supported'`.
  3. `ingest.ts`: accept `userId?: string` and `isPrivate?: boolean`; mark private when `isPrivate` or `isPrivateFeedUrl` matches typed URL or any redirect/final URL; skip `directFeedUrl` for private URLs; avoid reusing a public feed when `isPrivate: true`; pass `ownerId` and `aliases = []` when private; return `isPrivate`.
  4. `importer.ts`: pass `userId: row.user_id` to `ingestUrl`.
  5. `refresh.ts`: when `!feed.owner_id` and `movedTo && isPrivateFeedUrl(movedTo)`, clear `movedTo` so public feeds never follow/store private redirect URLs.
  6. `article.ts`: pass `userId` into `store.source(itemId, userId)`.
  7. `supabase/functions/api/index.ts`: read optional `private: boolean` in `/add-feed`, pass `userId` and `isPrivate` to `ingestUrl`, select `is_private` from `feeds_public`, and never log URLs.
  8. Update `ingest.test.ts`, `importer.test.ts`, `refresh.test.ts`, and `article.test.ts` to cover private ingest, Substack `/feed/private/`, redirect-to-private detection, OPML private import, public-to-private redirect suppression, and `article_source` caller forwarding.
- Check: `pnpm typecheck && pnpm test`
- Done when: End-to-end server and Edge Function paths handle private feeds without leaking URLs or cross-user items.
- Out of scope: Mobile UI changes (done in F.4). Don't push.

## Task 06-phase-2-plan.md · F.4
- Goal: Add the `"Private"` toggle in Explore, minimal `"Private"` badges on feed surfaces, and a terse confirmation before exporting OPML containing private feeds.
- Files: `apps/mobile/src/lib/api.ts` (change), `apps/mobile/src/data/add-feed.ts` (change), `apps/mobile/src/screens/ExploreScreen.tsx` (change), `apps/mobile/src/components/SearchResults.tsx` (change), `apps/mobile/src/components/FeedPreview.tsx` (change), `apps/mobile/src/components/FeedHeader.tsx` (change), `apps/mobile/src/screens/FollowsScreen.tsx` (change)
- Size: ~75 lines outside tests
- Steps:
  1. In `lib/api.ts`, add `is_private?: boolean` to `FeedCard` / `FollowedFeed` / `FeedPage` and remove `'private_not_supported'` from `AddFeedResponse` and `SearchResults.tsx`.
  2. In `data/add-feed.ts`, accept `isPrivate: boolean` in `useDiscover(input, isPrivate)`, include it in the query key, and send `{ url, private: isPrivate }` to `api/add-feed`.
  3. In `ExploreScreen.tsx`, show a compact `"Private"` switch (no helper text or secondary label) inline only when `looksLikeUrl(trimmed)` is true (resetting when input clears) and pass it to `useDiscover`.
  4. Render a minimal `"Private"` badge in `FeedPreview.tsx`, `FeedHeader.tsx`, and `FollowsScreen.tsx` rows when `feed.is_private` is true.
  5. In `FollowsScreen.tsx`, before calling `exportOpml(feeds, tags)`, if `feeds.some((f) => f.is_private)`, show a terse `Alert` (`"Export private feeds?"`, `"The file includes your private feed links."`, Cancel / Export).
- Check: `pnpm typecheck && pnpm test`
- Done when: Users can explicitly mark any URL private with zero clutter, see minimal `"Private"` badges, and confirm before exporting private URLs in OPML.
- Out of scope: Redesigning screen layout (Phase 5 Figma overhaul). Don't push.

## Task 06-phase-2-plan.md · F.5
- Goal: Add full cross-user private-feed DB tests, regenerate DB types, and tick Phase 2 complete.
- Files: `server/test/db/private-feeds.test.ts` (new), `server/src/database.types.ts` (change), `apps/mobile/src/lib/database.types.ts` (change), `docs/03-scope.md` (tick)
- Size: ~20 lines outside tests/generated types
- Steps:
  1. Create `server/test/db/private-feeds.test.ts` testing every invariant from the private-feeds design:
     - second user and `anon` cannot read private feed/URL/items through any table, view, or RPC (`feeds`, `items`, `feeds_public`, `item_cards`, `get_feed`, `get_feed_items`, `get_reader`, `get_timeline`, `search_feeds`, `article_source`);
     - second user cannot follow a private feed or bookmark/like its items (`42501`);
     - two users adding the same private URL get separate `feeds` rows, items, and `find_feed` results;
     - private feeds never appear in `explore_feeds`, `explore_popular`, `explore_random`, `explore_topics`, `inline_suggestions`, another user's `search_feeds`, or `claim_untagged_feeds`;
     - `merge_guest` preserves private feeds, follows, tags, bookmarks, likes, and reading positions—both for unique private URLs and when both guest and account own the same private URL (including older saved items missing from the account's copy);
     - deleting a user (`DELETE FROM auth.users`) and `prune_guests()` succeed when the user has bookmarked/liked items from their own private feed;
     - `prune-private-feeds` deletes stale unfollowed private feeds without saved items while preserving followed or saved ones.
  2. Run `pnpm db:types` (if local Supabase is running; otherwise update generated types to match the 5 baseline migrations) and verify `pnpm typecheck && pnpm test`.
  3. Tick **Private feeds** in `docs/03-scope.md`.
- Check: `pnpm typecheck && pnpm test`
- Done when: All automated tests and typechecks pass and all 6 Phase 2 items in `docs/03-scope.md` are ticked.
- Out of scope: Deploying or resetting remote Supabase (done explicitly with user approval). Don't push.
