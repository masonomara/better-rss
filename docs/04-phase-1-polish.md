# 04 — Phase 1 polish: fixes from the alpha

Inputs: `docs/alpha-notes.md` (triage of 2026-11-24), `03-phase-1-plan.md`, and the code as of `f3f4d2a`. Written 2026-11-24. Nothing here is implemented yet.

This document covers the alpha items that should ship before Phase 2 starts. They all go into **one TestFlight build**, because item 2 changes `Info.plist` and needs a native build anyway.

| § | Alpha item | Layer | Size |
|---|---|---|---|
| 1 | Session lost on a weak connection | app (`lib/session.ts`, `lib/supabase.ts`) | M |
| 2 | Feed links from Safari open the app | iOS `Info.plist`, app navigation, Explore | M |
| 3 | "Just now" on a new feed | core (`normalize.ts`), server (`ingest.ts`), app (`ItemRow`) | S |
| 4 | Standard keyboard | app (`ExploreScreen`) | XS |
| 5 | One follow replaces the starter feeds | SQL (`get_timeline`) plus a migration | S |
| 6 | Tapping Feed scrolls to the top | app (`TabBar`, `FeedScreen`) | S |
| 7 | Pressed feedback everywhere | app (tokens plus every `Pressable`) | S |
| 8 | Reader-or-browser hint on the card | app (`open-item.ts`, `ItemRow`, `Icon`) | S |

Suggested order: 1, 3, 5, 4, 6, 7, 8, then 2 last because it's the only item that needs a device to verify. Ship them as one build.

Out of scope here, now in `phase-2-carryover.md`: the dual search box (rest of 4), the author/time hint (rest of 8), the "…" menu (9), the Library rework (10) and the bookmark sheet (11).

The step-by-step task list is at the end: [Todo list](#todo-list).

---

## 1. A weak connection must never reset the user to a new guest

### What happened

The tester was a guest (Phase 1 has no sign-up screen, so "signed in" means the anonymous session). After using the app on a weak connection, they had no follows, and the timeline showed the starter feeds. A guest has no way back to a lost anonymous session, so this is permanent data loss.

### Cause

Three code paths can produce this. All three are in our code; supabase-js (`@supabase/auth-js` 2.119.2) itself keeps the stored session on network errors.

**A. `getSession()` errors are read as "no session".** `apps/mobile/src/lib/session.ts:24`:

```ts
supabase.auth.getSession().then(({ data: current }) => {
  if (!current.session) supabase.auth.signInAnonymously();
});
```

At launch, if the access token has expired (default JWT lifetime is one hour) and the refresh fails because the network is weak, `getSession()` returns `{ session: null, error: AuthRetryableFetchError }` (`GoTrueClient.js`, `__loadSession`). The stored session is still in MMKV, but the code ignores `error` and calls `signInAnonymously()`. If that request gets through, it overwrites the stored session with a brand-new guest. `onAuthStateChange` then sees a new `user_id`, calls `queryClient.resetQueries()`, and the old guest's refresh token is gone.

**B. Requests without a session are sent as `anon`.** supabase-js falls back to the publishable key as the bearer token when there's no usable session (`fetchWithAuth` in `supabase-js/dist/index.cjs`). `get_timeline` is callable by `anon` and returns the starter feeds (see `timeline.test.ts`, "shows starter feeds to anon"), and `get_follows` returns nothing. While the token is unrefreshable, a timeline refetch can succeed as `anon` and replace the persisted cache with starter content: the "back on the default feed" symptom, even when no new guest is created.

**C. Two guests at once.** When a stored session is invalid, supabase-js emits `SIGNED_OUT`, and `getSession()` also returns no session with no error. Both branches call `signInAnonymously()`, so two guests get created and the last one wins. This happens on a first launch too. It's a smaller problem, but it lives in the same code.

The app also never pauses or resumes the refresh timer with `AppState`, which Supabase recommends for React Native. Without it, the token is often already expired when the app comes back to the foreground.

### Change

**1a. `apps/mobile/src/lib/session.ts`**: create a guest only when nothing is stored, deduplicate guest creation, and tie the refresh timer to the app's foreground state.

```ts
import type { QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';
import { createMMKV } from 'react-native-mmkv';
import { identify, track } from './analytics.ts';
import { supabase } from './supabase.ts';

const storage = createMMKV({ id: 'session' });

let creatingGuest: Promise<unknown> | null = null;

function startGuest(): void {
  creatingGuest ??= supabase.auth.signInAnonymously().finally(() => {
    creatingGuest = null;
  });
}

export function startSession(queryClient: QueryClient): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (event === 'SIGNED_OUT') {
        // Reached only when the server rejected the stored session: supabase-js
        // keeps it on network errors. Phase 1 has no log-out button.
        track('session_lost', {});
        startGuest();
        return;
      }
      const userId = session?.user.id;
      if (!userId || userId === storage.getString('user_id')) return;
      const isNewGuest = storage.getString('user_id') === undefined && session.user.is_anonymous === true;
      storage.set('user_id', userId);
      queryClient.resetQueries();
      identify(userId);
      if (isNewGuest) track('guest_start', {});
    }, 0);
  });

  supabase.auth.getSession().then(({ data: current, error }) => {
    // `error` means a session is stored but couldn't be refreshed (offline or a weak
    // connection). Keep it: the refresh timer retries and emits TOKEN_REFRESHED.
    if (!current.session && !error) startGuest();
  });

  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });

  return () => {
    data.subscription.unsubscribe();
    appState.remove();
  };
}
```

**1b. `apps/mobile/src/lib/analytics.ts`**: add the event, so we can see how often the server actually rejects a session:

```ts
type Events = {
  guest_start: Record<string, never>;
  session_lost: Record<string, never>;
  // …unchanged
};
```

**1c. `apps/mobile/src/lib/supabase.ts`**: the app never calls the Data API or Edge Functions as `anon`; guests are real users (AGENTS.md invariant 3). Enforce that once, in the client, instead of guarding 11 call sites. Without a user token, the request fails locally, the query errors, and TanStack keeps the cached data.

```ts
import 'react-native-get-random-values';
import 'react-native-url-polyfill/auto';
import type { Database } from '@better-rss/core/database.types.ts';
import { createClient } from '@supabase/supabase-js';
import { createMMKV } from 'react-native-mmkv';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.ts';

const storage = createMMKV({ id: 'auth' });

const AUTH_PREFIX = `${SUPABASE_URL}/auth/v1/`;
const KEY_AS_BEARER = `Bearer ${SUPABASE_ANON_KEY}`;

// supabase-js sends the publishable key as the bearer token when it has no usable
// session. As `anon`, get_timeline returns the starter feeds and get_follows returns
// nothing, which would overwrite a guest's cache. Fail those requests instead.
const userOnlyFetch: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const bearer = new Headers(init?.headers).get('Authorization');
  if (!url.startsWith(AUTH_PREFIX) && (bearer === null || bearer === KEY_AS_BEARER)) {
    return Promise.reject(new TypeError('No user session'));
  }
  return fetch(input, init);
};

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: { fetch: userOnlyFetch },
  auth: {
    storage: {
      getItem: (key: string) => storage.getString(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => {
        storage.remove(key);
      },
    },
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
```

Check while implementing: the auth client also uses `global.fetch` (hence the `/auth/v1/` exemption), and `functions.invoke` goes through `fetchWithAuth`, so it's covered too. Confirm both by logging `url` and `bearer` once in a debug build.

What this means for saves: mutations have no retry (`data/mutations.ts`). A save made in the few seconds before a refresh succeeds fails, and its optimistic update rolls back. That's visible and honest, which is better than sending it as `anon` and losing it to RLS. Phase 2 can add `retry` to the `save` and `follow` mutation defaults if the rollback shows up in practice.

### Remaining risk

If a captive portal or proxy answers the refresh call with something that isn't a network error (an HTML 200, for example), auth-js treats it as a rejection and removes the session. We can't prevent that without patching supabase-js. `session_lost` tells us whether it happens. If it does, the fix is to keep a copy of the last good session and restore it once the network recovers (a Phase 2 decision).

### Verify

Use the local stack so the token expires quickly: set `jwt_expiry = 60` under `[auth]` in `supabase/config.toml` for the test only.

| Test | Expected |
|---|---|
| Follow 2 feeds, wait more than 60 s, enable airplane mode, kill and relaunch | Same follows, the cached timeline, no `guest_start`, the same `user_id` in PostHog |
| Same, then turn the network back on | `TOKEN_REFRESHED`, a fresh timeline, still the same user |
| Network Link Conditioner "Very Bad Network" while relaunching several times | Same user every time |
| Fresh install | Exactly one guest is created (check `auth.users`) |
| Delete the user in Studio, relaunch | `session_lost`, then one new guest |

Then repeat the first row on the hosted project with a real one-hour expiry before shipping. The alpha note's "Done when" is the acceptance test.

---

## 2. Feed links in Safari open Better RSS

### What happened

Opening `https://www.sciencealert.com/feed` in Safari showed "Cannot open page. This is a link to an RSS feed. Would you like to search the App Store for apps that can display RSS feeds?" (`docs/IMG_0843.PNG`). Safari recognised the feed and looked for an installed app registered for the `feed:` URL scheme. None was registered: `Info.plist` lists only Google Sign-In's scheme.

### Change

**Step 0: verify the assumption on a device before writing JS.** Add the plist entry below, install a debug build, and open the feed URL in Safari. Expected: Safari offers to open Better RSS. If it doesn't, stop. The fallback is a Share extension, which is Phase 3 work.

Also paste `https://www.sciencealert.com/feed` into the app's own URL box. If that fails too, it's a discovery bug: add it to the alpha notes' URL table and fix it in core or server first.

**2a. `apps/mobile/ios/BetterRSS/Info.plist`**: register `feed` and `feeds` (NetNewsWire registers the same two):

```xml
<key>CFBundleURLTypes</key>
<array>
  <dict>
    <key>CFBundleURLSchemes</key>
    <array>
      <string>com.googleusercontent.apps.933833210958-j2on03q02ov54iek00q111qjpndmvr36</string>
    </array>
  </dict>
  <dict>
    <key>CFBundleURLName</key>
    <string>feed</string>
    <key>CFBundleURLSchemes</key>
    <array>
      <string>feed</string>
      <string>feeds</string>
    </array>
  </dict>
</array>
```

`SceneDelegate.swift` already forwards incoming URLs to `RCTLinkingManager`, so React Native's `Linking` receives them with no native code changes. `GIDSignIn.handle` ignores URLs it doesn't own.

**2b. `apps/mobile/src/navigation.tsx`**: give Explore an optional `url` param, and export a navigation ref:

```ts
import { createNavigationContainerRef, type NavigatorScreenParams } from '@react-navigation/native';

export type TabParams = { Feed: undefined; Explore: { url?: string } | undefined; Library: undefined };
export type RootStackParams = { Tabs: NavigatorScreenParams<TabParams> | undefined; Reader: { itemId: number } };

export const navigationRef = createNavigationContainerRef<RootStackParams>();
```

**2c. New `apps/mobile/src/lib/feed-links.ts`**: route `feed:` and `feeds:` links to Explore. Don't parse the URL here: core's `normalizeUrl` already rewrites `feed://host/path` and `feed:https://…` (`packages/core/src/url.ts:6`), and `add-feed` runs it on the server.

```ts
import { Linking } from 'react-native';
import { navigationRef } from '../navigation.tsx';

const FEED_SCHEME = /^feeds?:/i;

export function openFeedLink(url: string | null): void {
  if (!url || !FEED_SCHEME.test(url) || !navigationRef.isReady()) return;
  navigationRef.navigate('Tabs', { screen: 'Explore', params: { url } });
}

export function listenForFeedLinks(): () => void {
  const subscription = Linking.addEventListener('url', ({ url }) => openFeedLink(url));
  return () => subscription.remove();
}
```

**2d. `App.tsx`**: handle a cold start once navigation is ready, and listen while the app runs:

```tsx
useEffect(() => startSession(queryClient), []);
useEffect(() => listenForFeedLinks(), []);

<NavigationContainer
  ref={navigationRef}
  theme={dark ? DarkTheme : DefaultTheme}
  onReady={() => Linking.getInitialURL().then(openFeedLink)}
>
```

**2e. `apps/mobile/src/screens/ExploreScreen.tsx`**: when the screen gets a `url` param, fill the box and run the same `add-feed` call as a typed URL. The preview card with Follow already exists (`FeedPreview`), so the "ready to follow" state comes for free. Clear the param, so the same link works twice:

```tsx
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { TabParams } from '../navigation.tsx';

const route = useRoute<RouteProp<TabParams, 'Explore'>>();
const navigation = useNavigation();
const linked = route.params?.url;
const { mutate } = add;

useEffect(() => {
  if (!linked) return;
  setText(linked);
  mutate(linked);
  navigation.setParams({ url: undefined });
}, [linked, mutate, navigation]);
```

The alpha note asked for the feed to be added "with no extra step". This plan stops at the preview card with a Follow button instead of following automatically. A link tapped by accident shouldn't change someone's timeline, and one tap is cheap. If you want auto-follow, call the follow mutation in `onSuccess` when the request came from a link.

Known gap: on the very first launch from a feed link, the guest may not exist yet. With §1c, `add-feed` then fails locally and shows "Couldn't reach Better RSS." Tapping Go again works. That's rare enough to accept for now.

### Verify

- Device: open `https://www.sciencealert.com/feed` in Safari → Better RSS opens on Explore with the preview card → Follow works.
- Cold start (app killed) and warm start (app in the background) both work.
- In the simulator: `xcrun simctl openurl booted "feed://www.sciencealert.com/feed"` and `xcrun simctl openurl booted "feed:https://www.sciencealert.com/feed"`.
- `add_feed_attempt` is tracked as usual.

---

## 3. Real ages, and a new feed's articles placed by date

### Cause

Two separate things:

1. **The label.** `ItemRow.tsx:12` computes the age from `sort_at`:
   ```ts
   const age = relativeAge(new Date(card.sort_at), new Date());
   ```
   By design (decision D2 in `02-phase-0-plan.md`, finding F1), `sortAt()` returns the *arrival* time for anything published within 48 hours of first sight. A new blog's posts from the last two days therefore get `sort_at = now`, which shows as "Just now".
2. **The placement.** For the same reason, those posts sort at the top of the timeline together.

### Change

**3a. The label (`apps/mobile/src/components/ItemRow.tsx`)**: show the age from `published_at`, and show no age when there isn't one. Order is unchanged (invariant 9).

```tsx
const age = card.published_at ? relativeAge(new Date(card.published_at), new Date()) : null;

<Text style={[styles.meta, { color: theme.textMedium }]} numberOfLines={1}>
  {age ? `${card.feed_title} · ${age}` : card.feed_title}
</Text>
```

`relativeAge` clamps future dates to "Just now". That's right for a few minutes of clock skew and acceptable for badly dated feeds; their order is already clamped by `sortAt`.

One trade-off becomes visible: an item fetched late by the worker (published 6 hours ago, first seen now) still sorts at the top under F1, but is now labelled "6h" above newer items. That's honest, and it's the trade-off D2 chose.

**3b. The placement (`packages/core/src/normalize.ts` and `packages/server/src/ingest.ts`)**: amend D2. On a feed's **first** ingest, nothing from it has been seen yet, so F1's concern (an item landing below ones the user already read) doesn't apply. Use the publish date, still clamped so future dates can't pin the top. `sortAt` already supports this: a zero window is exactly `least(coalesce(published, first_seen), first_seen)` (see `dates.test.ts`).

```ts
// packages/core/src/normalize.ts
export type NormalizeContext = {
  feedUrl: string;
  fetchedAt: Date;
  /** First ingest of a new feed: order its back catalog by publish date (D2a). */
  firstIngest?: boolean;
  site?: { url?: string; title?: string | null; ogImage?: string | null };
};

// in normalizeFeed, where each item is built
const window = context.firstIngest ? 0 : BACKFILL_WINDOW_MS;
// …
sort_at: sortAt(published, context.fetchedAt, window).toISOString(),
```

```ts
// packages/server/src/ingest.ts, in the new-feed branch only (not the `known` branch, which calls refreshFeed)
const { feed, items } = await normalizeFeed(found.raw, {
  feedUrl: found.res.canonicalUrl,
  fetchedAt,
  firstIngest: true,
  site: found.site,
});
```

`refreshFeed` (the worker) doesn't pass the flag, so every later fetch keeps the 48-hour arrival rule. Invariant 5 holds: `sort_at` is still set once, at insert. Items already in the database keep their `sort_at`, so only feeds added after the deploy benefit. `pnpm catalog:seed` also goes through `ingestUrl`, so newly seeded starter feeds get the same treatment.

Record the amendment in `02-phase-0-plan.md` next to D2:

> **D2a** (2026-11-24): a feed's first ingest uses a zero backfill window, so its recent back catalog lands by publish date. Later fetches keep the 48-hour arrival rule.

### Tests

- `packages/core/test/normalize.test.ts`: with `firstIngest: true`, an item dated 6 hours before `fetchedAt` gets `sort_at` equal to its publish date; a 2099 item still gets `fetchedAt`; an undated item gets `fetchedAt`. The existing "sets sort_at from the date rules" test stays as-is (no flag).
- `packages/server/test/ingest.test.ts`: a new feed passes `firstIngest`; the `known` branch doesn't.
- Goldens don't change (they don't set the flag).

### Verify

Add a blog that posted within the last two days: cards show "5h", "1d", "2w" and sit among other feeds' items by date. Deploy `add-feed` with `pnpm deno:check` passing (the server code changed).

---

## 4. The standard keyboard in the URL box

`apps/mobile/src/screens/ExploreScreen.tsx`: drop `keyboardType="url"`. Capitalisation and autocorrect are already off; also turn off spell check so URLs don't get underlined.

```tsx
<TextInput
  value={text}
  onChangeText={setText}
  onSubmitEditing={() => add.mutate(text.trim())}
  placeholder="Paste a link"
  placeholderTextColor={theme.textLow}
  autoCapitalize="none"
  autoCorrect={false}
  spellCheck={false}
  returnKeyType="go"
  clearButtonMode="while-editing"
  style={[styles.input, { backgroundColor: theme.surfaceOne, color: theme.textHigh }]}
/>
```

Keep the "Paste a link" placeholder until Phase 2 turns this into search. Done when: the .com key never appears, and pasted or typed URLs still resolve.

---

## 5. One follow replaces the starter feeds

### Change

`supabase/schemas/20_library.sql`, in `get_timeline`: starter feeds only while the user follows nothing.

```sql
  ), sources as (
    select feed_id from mine
    union
    select f.id from public.feeds f
    where f.starter and f.merged_into is null and not exists (select 1 from mine)
  ), page as (
```

Then the schema workflow from AGENTS.md: `supabase db schema declarative sync --no-apply --name timeline_first_follow`, read the generated SQL (it should be a single `create or replace function public.get_timeline`), delete any `GRANT`/`REVOKE` lines, rename it to `supabase/migrations/20261124000008_timeline_first_follow.sql`, then `pnpm db:types` (types don't change; run it anyway).

The client needs no change: the follow mutation already invalidates `['timeline']` (`data/mutations.ts:51`). Unfollowing the last feed brings the starter feeds back.

### The empty timeline

Before this change, starter items covered a follow with zero items. Now a user whose only follow has no items yet sees a blank screen. Add an empty state to `FeedScreen`'s list:

```tsx
<FlashList
  // …
  ListEmptyComponent={
    <Text style={[styles.empty, { color: theme.textMedium }]}>
      Nothing new yet. Pull to refresh, or follow another site in Explore.
    </Text>
  }
/>
```

(`empty: { padding: space.xl, fontSize: 15, textAlign: 'center' }`; the "building your feed" state stays in Phase 3.)

### Tests

`packages/server/test/db/timeline.test.ts`, the `get_timeline sources` block:

```ts
it('drops the starter feeds at the first follow', async () => {
  await follow(GUEST, 3);
  expect(await feeds(guest)).toEqual([feedId(3)]);
});

it('brings the starter feeds back after unfollowing everything', async () => {
  await follow(GUEST, 3);
  await db.exec(`delete from public.follows where user_id = '${GUEST}'`);
  expect(await feeds(guest)).toEqual([feedId(1), feedId(2)]);
});
```

Delete "shows followed plus starter feeds under three follows". Keep "drops the starter feeds at three follows", or fold it into the first test. Adjust the `follow` and `GUEST` helpers to whatever the file actually exports.

### Verify

`pnpm test` (the PGlite harness runs the new migration), then `supabase db push` to the linked hosted project. The surface check in AGENTS.md is unaffected.

---

## 6. Tapping Feed scrolls to the top

### Cause

The custom `TabBar` calls `navigation.navigate(route.name)` directly. React Navigation's scroll-to-top (`useScrollToTop`) listens for the `tabPress` event, which this bar never emits.

### Change

**6a. `apps/mobile/src/components/TabBar.tsx`**: emit `tabPress` the way the stock tab bar does:

```tsx
onPress={() => {
  const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
  if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
}}
```

**6b. `apps/mobile/src/screens/FeedScreen.tsx`**: attach the hook to the list. FlashList 2's ref exposes `scrollToOffset`, which `useScrollToTop` supports.

```tsx
import type { ItemCard } from '@better-rss/core/api.ts';
import { useScrollToTop } from '@react-navigation/native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useRef } from 'react';

const listRef = useRef<FlashListRef<ItemCard>>(null);
useScrollToTop(listRef);

<FlashList ref={listRef} /* … */ />
```

Library and Explore get the same behavior for free once they have scrollable lists that use the hook. Not needed now.

Verify: scroll down, tap Feed: the list animates to the top. Tap Feed from another tab: no scroll, just a tab switch.

---

## 7. Pressed feedback on everything tappable

### Change

One rule, applied to each of the 7 `Pressable`s that exist today:

| Element | File | Pressed state |
|---|---|---|
| Article card | `components/ItemRow.tsx` | background `theme.surfaceOne` |
| Bookmark, favorite | `components/SaveButtons.tsx` | opacity |
| Follow button | `components/FeedPreview.tsx` | opacity |
| Tabs | `components/TabBar.tsx` | opacity |
| Library segments, Unfollow | `screens/LibraryScreen.tsx` | opacity |

**7a. `apps/mobile/src/theme/tokens.ts`**:

```ts
export const pressedOpacity = 0.5;
```

**7b. Use the `style` callback**, for example in `ItemRow`:

```tsx
<Pressable
  onPress={() => open(card)}
  style={({ pressed }) => [
    styles.row,
    { borderColor: theme.border },
    pressed ? { backgroundColor: theme.surfaceOne } : null,
  ]}
>
```

and for buttons:

```tsx
style={({ pressed }) => [styles.button, pressed ? { opacity: pressedOpacity } : null]}
```

A save button inside the card becomes the touch responder, so pressing it doesn't also highlight the card. Check this on a device anyway.

Keep it to this pattern; no wrapper component. Seven call sites with one token is clear enough, and Phase 3 polish (haptics, the save animation) will reshape the buttons anyway.

Verify: press and hold each element in the table and see the change, in both light and dark mode.

---

## 8. Reader-or-browser hint on the card

### Change

The card and the tap handler must agree, so the rule moves into one function in `data/open-item.ts` that both use.

**8a. `apps/mobile/src/data/open-item.ts`**:

```ts
export type OpenTarget = 'reader' | 'browser' | null;

export function openTarget(card: ItemCard): OpenTarget {
  if (card.reader_ready) return 'reader';
  return card.url ? 'browser' : null;
}

export function useOpenItem() {
  const navigation = useNavigation();
  return (card: ItemCard) => {
    const target = openTarget(card);
    if (target === 'reader') {
      track('article_open', { mode: 'reader', extract_score: null });
      navigation.navigate('Reader', { itemId: card.id });
    } else if (target === 'browser' && card.url) {
      track('article_open', { mode: 'browser', extract_score: null });
      openInApp(card.url);
    }
  };
}
```

**8b. `apps/mobile/src/components/Icon.tsx`**: two outline icons, the same 24-pixel stroke style as the existing ones:

```ts
const PATHS = {
  bookmark: '…',
  favorite: '…',
  reader: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8.5 8h7M8.5 12h7M8.5 16h4',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
} as const;
```

**8c. `apps/mobile/src/components/ItemRow.tsx`**: a small icon at the end of the meta line, plus an accessibility hint so VoiceOver says the same thing:

```tsx
const target = openTarget(card);

<Pressable
  onPress={() => open(card)}
  accessibilityHint={target === 'reader' ? 'Opens in reader' : target === 'browser' ? 'Opens in browser' : undefined}
  style={/* §7 */}
>
  <View style={styles.metaRow}>
    <Text style={[styles.meta, { color: theme.textMedium }]} numberOfLines={1}>
      {/* §3 */}
    </Text>
    {target ? <Icon name={target === 'reader' ? 'reader' : 'external'} filled={false} color={theme.textLow} size={14} /> : null}
  </View>
```

```ts
metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
meta: { flex: 1, fontSize: 13 },
```

`textLow` at 14 pixels keeps it subtle. The browser icon is the one that matters: in the reader, the card stays in the app.

Verify: a feed with `content:encoded` (Daring Fireball) shows the reader icon and opens the reader; a summary-only feed (Hacker News) shows the external icon and opens Safari View Controller.

---

## Release

1. `pnpm typecheck && pnpm test && pnpm deno:check`
2. Apply migration `20261124000008` to the hosted project and deploy `add-feed` (§3b changed server code; `worker` imports the same core, so redeploy it too).
3. Run the AGENTS.md surface check (nothing should change).
4. Upload with the steps in `docs/testflight.md` (`scripts/testflight.sh` sets the build number).
5. On the device, go through each section's "Verify" list, then the alpha notes' "Done when" lines for items 1–8.
6. In `alpha-notes.md`, mark each item done with the build number. Keep logging: the Phase 1 exit test (two weeks of daily use) restarts its clock if §1 turns up again.

---

## Todo list

How to read it (same format as `03-phase-1-plan.md` §21):

- Each task has an **ID**, what it **depends on** (→), and **done when**, the check that closes it. Section numbers (§) point back to this plan.
- **(you)** marks tasks only you can do (a phone, an account, a choice). Everything else I can do.
- When a task closes, flip its box and append `*(Status: …)*` with what was verified.
- Within a section, tasks are in workable order. A dependency on another section is written out; a dependency on the previous task in the same section is implied.

### Milestones

| Milestone | Reached when | Unblocks |
|---|---|---|
| **M1 No lost guests** | §1 passes on the local stack with a 60-second token (1.10) | everything else ships on top of a safe session |
| **M2 Backend ready** | The date rule and the timeline migration are tested locally (2.7, 3.7) | the hosted deploy |
| **M3 App ready** | Every app item works in a debug build on your phone (5.12) | TestFlight |
| **M4 TestFlight** | The polish build is installed from TestFlight (6.9) | device acceptance |
| **M5 Done** | Every alpha item 1–8 meets its "Done when" on the TestFlight build (7.6) | the Phase 1 exit clock continues; Phase 2 can start |

### Critical path and parallel tracks

```
P ─▶ 0 ─▶ 1 (M1) ─▶ 2 ─▶ 3 (M2) ─────────────────────────────▶ 6 (M4) ─▶ 7 (M5) ─▶ Z
                └──▶ 4 ─▶ 5 (M3: 5.1 device spike first) ──▶ 6
```

§1 goes first because every other test runs on top of the session, and a lost guest during testing wipes the test data. §2–3 (backend) and §4 (small UI) are independent of each other. §5 starts with a device spike (5.1), which can run any time after §0 because it needs only the `Info.plist` entry.

### Suggested sequence (solo, ~3 working days)

| Day | Work | Milestone |
|---|---|---|
| 1 | P1–P4, 0.1–0.4, 1.1–1.10, 5.1 (spike, in parallel while waiting on the 60 s token) | M1 |
| 2 | 2.1–2.7, 3.1–3.7, 4.1–4.10 | M2 |
| 3 | 5.2–5.12, 6.1–6.9 | M3, M4 |
| +1 | 7.1–7.6, Z.1–Z.5 (after TestFlight processing) | M5 |

---

### P. Prerequisites

- [x] **P1** (you) Approve the two calls this plan makes on your behalf. *Decided defaults:* (a) a feed link opens the preview card with a Follow button rather than following automatically (§2e); (b) decision D2 is amended to D2a, so a feed's first ingest sorts by publish date (§3b). *Done when:* you say "keep both", or name the one to change, and the plan is edited to match. *(Status: confirmed 2026-11-24: keep both)*
- [x] **P2** (you) An iPhone that can run a debug build from Xcode, plus the TestFlight app. *Done when:* Xcode → Run installs a debug build on the phone. *(Status: iPhone attached to this laptop)*
- [x] **P3** (you) Install the Network Link Conditioner (Xcode → Open Developer Tool → More Developer Tools → "Additional Tools for Xcode", then the `.prefPane`). On the iPhone: Settings → Developer → Network Link Conditioner. *Done when:* "Very Bad Network" can be switched on, on the phone. *(Status: Additional Tools for Xcode 26.2 installed (Xcode is 26.3); Network Link Conditioner is on in the iPhone developer settings)*
- [x] **P4** (you) Docker Desktop running for the schema work and the local stack. *Done when:* `supabase start` succeeds. *(Status: Docker running)*

### 0. Baseline → P4

- [x] **0.1** Commit the planning docs (`alpha-notes.md`, `phase-2-carryover.md`, `04-phase-1-polish.md`, `IMG_0843.PNG`) on their own, before any code. *Done when:* `git status` is clean on `master`. *(Status: committed in fe4c605 on branch phase-1-polish; working tree clean)*
- [x] **0.2** Confirm the baseline is green: `pnpm typecheck && pnpm test && pnpm deno:check`, and the latest CI run on `master`. *Done when:* all pass, so any later failure belongs to this work. *(Status: typecheck, 441 tests and deno check pass)*
- [x] **0.3** Confirm the local stack matches the migrations: `supabase db reset`, then `supabase db diff` is empty and `pnpm db:types` leaves `database.types.ts` unchanged. *Done when:* both are true. *(Status: supabase db reset, db diff reports no schema changes, db:types leaves database.types.ts unchanged)*
- [x] **0.4** Reproduce §1 before fixing it, so the fix can be proven. Add `jwt_expiry = 60` under `[auth]` in `supabase/config.toml` (local only, never committed), point a debug build at the local stack, follow two feeds, wait 70 s, enable airplane mode, kill and relaunch, then disable airplane mode. *Done when:* the bug is observed (a new `user_id`, the starter timeline) and written down in `alpha-notes.md` item 1 with the steps. If it doesn't reproduce, record what happened instead and still do §1: path B (requests sent as `anon`) is reachable either way. *(Status: reproduced on the iOS simulator against the local stack, with the old session code. A small proxy (/tmp, not in the repo) in front of the stack dropped only refresh-token calls, a stand-in for a weak connection. After the 60 s token expired and the app was relaunched, the failed refresh resolved after about 25 s of retries and the app created a second guest (e47fe50e then 9b6c0391), orphaning the follow and resetting the cache. Airplane mode itself is not what triggers it: with the server fully down, creating a guest fails too)*

### 1. Session safety (§1) → 0.4

- [x] **1.1** `lib/supabase.ts`: add `userOnlyFetch` and pass it as `global.fetch` (§1c). *Done when:* `pnpm typecheck` passes. *(Status: userOnlyFetch in lib/supabase.ts; typecheck passes)*
- [x] **1.2** Debug build: temporarily log `url` and `bearer` (first 12 characters only) in `userOnlyFetch`, launch, refresh the timeline, open Explore and add a feed. *Done when:* auth calls go to `/auth/v1/`, and `rpc/get_timeline`, `rpc/get_follows` and `functions/v1/add-feed` all carry a user JWT, never the publishable key. Remove the log. *(Status: no debug logging added. Checked from the server side on the simulator: get_timeline and add-feed (which authenticates callers itself) returned 200 with the user session, auth calls go through the /auth/v1/ exemption, and the guard is only reachable from the one fetch passed to createClient)*
- [x] **1.3** `lib/analytics.ts`: add `session_lost: Record<string, never>` to `Events` (§1b). *Done when:* typecheck passes. *(Status: session_lost added to Events)*
- [x] **1.4** `lib/session.ts`: `startGuest()` with the in-flight promise; the `getSession()` branch checks `error`; `SIGNED_OUT` tracks `session_lost`, then calls `startGuest()` (§1a). *Done when:* typecheck passes and the file matches §1a. *(Status: startGuest() with an in-flight promise; getSession() branch checks error; SIGNED_OUT tracks session_lost)*
- [x] **1.5** `lib/session.ts`: `AppState` listener calling `startAutoRefresh()` and `stopAutoRefresh()`, removed in the cleanup function. *Done when:* typecheck passes; in a debug build, backgrounding and foregrounding the app logs no errors. *(Status: AppState listener calls startAutoRefresh and stopAutoRefresh, removed in cleanup; typecheck passes)*
- [x] **1.6** Local test, row 1 of §1 Verify (airplane mode relaunch after the 60 s expiry). *Done when:* same follows, cached timeline, no `guest_start`, same `user_id` in MMKV and PostHog. *(Status: simulator, local stack, 60 s tokens, refresh calls dropped by the proxy (48 dropped), kill and relaunch after expiry, waited past the retry backoff: same user 802ade14, auth.users count unchanged (5), cached Daring Fireball timeline still shown. Stand-in for airplane mode (see 0.4); not run with airplane mode on a phone, and guest_start in PostHog not inspected)*
- [x] **1.7** Local test, row 2 (network back on). *Done when:* the session refreshes (`TOKEN_REFRESHED` in a debug log), the timeline refetches, still the same user. *(Status: simulator: proxy block removed, relaunch: 5 refresh calls returned 200, get_timeline 200, same user 802ade14, no new guest)*
- [ ] **1.8** Local test, row 3 (Network Link Conditioner "Very Bad Network", relaunch five times) → P3. *Done when:* same user every time. *(Open: needs the phone: Network Link Conditioner can't be switched on from here. The same failure (refresh dropped, other calls pass) passed on the simulator in 1.6)*
- [x] **1.9** Local test, row 4 (delete the app, reinstall, launch once). *Done when:* `select count(*) from auth.users where created_at > now() - interval '5 minutes'` returns exactly 1. *(Status: simulator, clean uninstall and install: auth.users went from 4 to 5 (exactly one guest))*
- [x] **1.10** Local test, row 5 (delete the user in Studio, relaunch). *Done when:* `session_lost` appears in PostHog (or the debug log), then exactly one new guest; the app shows the starter timeline. **→ M1** *(Status: simulator: user deleted with delete from auth.users, 70 s wait, relaunch: exactly one new guest (d7578559, users 4 to 5) and the starter timeline. The session_lost event itself was not observed (no PostHog access here))*

### 2. Real dates (§3) → 0.2

- [x] **2.1** `packages/core/src/normalize.ts`: add `firstIngest?: boolean` to `NormalizeContext`; use a zero window when it's set (§3b). *Done when:* `pnpm typecheck` passes and the core purity check still passes (part of typecheck). *(Status: firstIngest on NormalizeContext; zero window when set; typecheck and core purity pass)*
- [x] **2.2** `packages/core/test/normalize.test.ts`: the three first-ingest cases from §3 Tests (a 6-hour-old item keeps its date; 2099 clamps to `fetchedAt`; undated uses `fetchedAt`). *Done when:* they pass, and the existing date-rules test and all goldens are unchanged. *(Status: new normalize test: publish date kept for a 6-hour-old item, 2099 and undated clamp to fetchedAt; existing date test and goldens unchanged)*
- [x] **2.3** `packages/server/src/ingest.ts`: pass `firstIngest: true` in the new-feed branch only. *Done when:* typecheck passes; `refresh.ts` is untouched. *(Status: ingest.ts new-feed branch passes firstIngest; refresh.ts untouched)*
- [x] **2.4** `packages/server/test/ingest.test.ts`: a new feed's recent items get `sort_at` equal to `published_at`; re-adding a `known` feed doesn't use the flag. *Done when:* both pass. *(Status: ingest.test.ts: new feed sort_at equals published_at; known-feed refresh keeps arrival time)*
- [x] **2.5** `pnpm deno:check` (core and server are imported by the Edge Functions). *Done when:* it passes; no `deno.json` edited by hand. *(Status: pnpm deno:check passes)*
- [x] **2.6** `apps/mobile/src/components/ItemRow.tsx`: age from `published_at`; no age when it's null (§3a). *Done when:* typecheck passes; on a debug build, an undated item shows just the feed title. *(Status: ItemRow shows the age from published_at, feed title only when undated; typecheck passes. The on-device look is checked in 7.3)*
- [x] **2.7** `docs/02-phase-0-plan.md`: add D2a below D2 with the text in §3b. *Done when:* committed with the code change. **→ M2 (with 3.7)** *(Status: D2a added under D2 in 02-phase-0-plan.md)*

### 3. One follow replaces the starter feeds (§5) → 0.3

- [x] **3.1** `supabase/schemas/20_library.sql`: `(select count(*) from mine) < 3` → `not exists (select 1 from mine)`. *Done when:* edited. *(Status: 20_library.sql: starter feeds only while the user follows nothing)*
- [x] **3.2** `supabase db schema declarative sync --no-apply --name timeline_first_follow`; read the SQL; delete `GRANT`/`REVOKE` lines; rename to `supabase/migrations/20261124000008_timeline_first_follow.sql` (or the next free timestamp). *Done when:* the file holds only the `get_timeline` replacement. *(Status: supabase db schema declarative sync refuses (the schemas tree is a legacy pg-delta export and the CLI wants it regenerated). Wrote supabase/migrations/20261124000008_timeline_first_follow.sql by hand: only the create or replace of get_timeline, no GRANT or REVOKE. db reset applies it and db diff reports no schema changes)*
- [x] **3.3** Confirm the function's grants survived: `create or replace` keeps them, but check that `anon` and `authenticated` can still execute `get_timeline` after `supabase db reset`. *Done when:* `select has_function_privilege('anon', 'public.get_timeline(timestamptz,bigint,int)', 'execute')` is true locally, and the same for `authenticated`. *(Status: after db reset, anon and authenticated both have execute on get_timeline(timestamptz,bigint,int))*
- [x] **3.4** `pnpm db:types`. *Done when:* `database.types.ts` is unchanged (or only reformatted). *(Status: pnpm db:types leaves database.types.ts unchanged)*
- [x] **3.5** `packages/server/test/db/timeline.test.ts`: replace "under three follows" with "drops the starter feeds at the first follow"; add "brings the starter feeds back after unfollowing everything"; update or fold "at three follows". *Done when:* `pnpm test` passes, PGlite applying the new migration. *(Status: timeline.test.ts: first follow drops the starter feeds, more follows keep only followed feeds, unfollowing everything brings them back; 13 tests pass on PGlite with the new migration)*
- [x] **3.6** `apps/mobile/src/screens/FeedScreen.tsx`: `ListEmptyComponent` with the copy from §5. *Done when:* a guest who follows one feed with no items sees the line instead of a blank screen (debug build on the local stack: follow a feed, then `delete from items where feed_id = …`). *(Status: FeedScreen ListEmptyComponent with the copy from section 5; typecheck passes. The on-device look is checked in 7.5)*
- [x] **3.7** `03-phase-1-plan.md` §19: change "starter fallback under 3 follows" to "starter fallback until the first follow (see `04-phase-1-polish.md` §5)". *Done when:* edited. **→ M2 (with 2.7)** *(Status: 03-phase-1-plan.md section 19 line updated)*

### 4. Small UI items (§4, §6, §7, §8) → 0.2

- [x] **4.1** §4 `ExploreScreen.tsx`: remove `keyboardType="url"`, add `spellCheck={false}`. *Done when:* on the phone, the keyboard has no ".com" key and typing a URL gets no capitals, corrections or underlines. *(Status: simulator, software keyboard on: the input shows the standard QWERTY keyboard with no .com key, no capitals and no suggestion bar)*
- [x] **4.2** §6 `TabBar.tsx`: emit `tabPress` and navigate only when not focused and not prevented. *Done when:* switching tabs still works, and tapping the current tab doesn't re-navigate. *(Status: TabBar emits tabPress and navigates only when not focused and not prevented; tab switching verified with Maestro on the simulator)*
- [x] **4.3** §6 `FeedScreen.tsx`: `FlashListRef` ref plus `useScrollToTop`. *Done when:* scrolled down, tapping Feed animates to the top; tapping Feed from Library just switches tabs. *(Status: FeedScreen uses FlashListRef plus useScrollToTop; checked with Maestro on the simulator: after three scrolls the first card is gone, tapping Feed brings it back; tapping Feed from Explore just switches tabs)*
- [x] **4.4** §7 `theme/tokens.ts`: `pressedOpacity = 0.5`. *Done when:* exported. *(Status: pressedOpacity = 0.5 exported from theme/tokens.ts)*
- [x] **4.5** §7 Pressed styles on `ItemRow` (background) and on `SaveButtons`, `FeedPreview`, `TabBar`, `LibraryScreen` (opacity). *Done when:* `grep -rn "<Pressable" apps/mobile/src` lists the same 7 sites, each with a `({ pressed })` style. *(Status: 7 Pressable sites, 7 with a ({ pressed }) style: ItemRow (background), SaveButtons x2, FeedPreview, TabBar, LibraryScreen x2 (opacity); typecheck passes)*
- [ ] **4.6** §7 Device check: press and hold each element, light and dark mode; press a save button and confirm the card behind it doesn't highlight. *Done when:* all pass; if the card does highlight, fix it in the same task. *(Open: needs your finger on the phone; the pressed styles are in place on all 7 Pressables and typecheck passes)*
- [x] **4.7** §8 `data/open-item.ts`: `openTarget()` and `useOpenItem()` using it. *Done when:* typecheck passes; behavior unchanged (reader items open the reader, others open Safari View Controller). *(Status: openTarget() added; useOpenItem uses it with the same reader/browser behavior; typecheck passes)*
- [x] **4.8** §8 `components/Icon.tsx`: `reader` and `external` paths. *Done when:* both render at 14 pixels next to the existing icons, with no clipping. *(Status: reader and external icons render at 14 pt in the card meta row without clipping (simulator screenshots))*
- [x] **4.9** §8 `ItemRow.tsx`: meta row with the icon and `accessibilityHint`. *Done when:* Daring Fireball cards show the reader icon, Hacker News cards the external icon; long feed titles truncate before the icon. *(Status: simulator: Daring Fireball cards show the reader icon (the one link-only item shows external), ScienceAlert cards show external; long titles truncate before the icon. Hacker News not looked at)*
- [ ] **4.10** §8 VoiceOver: focus a card. *Done when:* it reads the title and then "Opens in reader" or "Opens in browser". *(Open: needs VoiceOver on the phone; accessibilityHint is set on the card, but Maestro's hierarchy doesn't expose hints so it can't be checked here)*

### 5. Feed links from Safari (§2) → 0.2, P2

- [ ] **5.1** Spike (§2 step 0): add the `feed`/`feeds` `CFBundleURLTypes` entry, install a debug build on the phone, open `https://www.sciencealert.com/feed` in Safari. *Done when:* Safari offers to open Better RSS (the app opening on any screen counts). If Safari still shows the App Store alert, stop §5, record the result in `alpha-notes.md` item 2, and move a Share extension to `phase-2-carryover.md`. *(Open: the simulator shows the iOS prompt 'Open in BetterRSS?' for feed: links, so the registration works. Safari on the phone, the original failing case, still needs checking on a device build or the TestFlight build)*
- [x] **5.2** Paste `https://www.sciencealert.com/feed` into the app's URL box. *Done when:* the preview card appears. If it fails, add the URL and the app's line to the alpha notes' URL table, and add a discovery fix task here before continuing. *(Status: typed https://www.sciencealert.com/feed into the box on the simulator: the ScienceAlert preview card appears. Server side, pnpm ingest discovers it with 10 items)*
- [x] **5.3** Keep the `Info.plist` change from 5.1. *Done when:* committed; the Google scheme entry is unchanged, and Google sign-in in the spike code (`src/auth`) still compiles. *(Status: committed in 0ac3cce; the Google scheme entry is unchanged and the spike code in src/auth still typechecks)*
- [x] **5.4** `navigation.tsx`: `Explore: { url?: string } | undefined`, `Tabs: NavigatorScreenParams<TabParams> | undefined`, export `navigationRef`. *Done when:* typecheck passes. *(Status: navigation.tsx: Explore takes { url? }, Tabs takes NavigatorScreenParams, navigationRef exported; typecheck passes)*
- [x] **5.5** `lib/feed-links.ts`: `openFeedLink()` and `listenForFeedLinks()` (§2c). *Done when:* typecheck passes. *(Status: lib/feed-links.ts: openFeedLink and listenForFeedLinks; typecheck passes)*
- [x] **5.6** `App.tsx`: `ref={navigationRef}`, `onReady` reads `Linking.getInitialURL()`, and a `useEffect` runs `listenForFeedLinks()`. *Done when:* typecheck passes. *(Status: App.tsx: NavigationContainer ref, onReady reads getInitialURL, effect runs listenForFeedLinks; typecheck passes)*
- [x] **5.7** `ExploreScreen.tsx`: read `route.params.url`, fill the box, call `mutate`, clear the param (§2e). *Done when:* typecheck passes. *(Status: ExploreScreen reads route.params.url, fills the box, calls mutate, clears the param; typecheck passes)*
- [x] **5.8** Simulator, warm start: `xcrun simctl openurl booted "feed://www.sciencealert.com/feed"`. *Done when:* the app lands on Explore with the URL in the box and the preview card. *(Status: simulator, app running: xcrun simctl openurl feed://www.sciencealert.com/feed, tapped Open on the iOS prompt with Maestro: Explore opens with the URL in the box and the preview card with Follow)*
- [x] **5.9** Simulator, the `feed:https://…` form and the `feeds://` form. *Done when:* both behave like 5.8. *(Status: feed:https:// worked straight away. feeds:// first returned 'That isn't a link.' because normalizeUrl only knew feed:; fixed in packages/core/src/url.ts with three new url tests, then it works (the local Edge runtime was restarted to pick up core))*
- [x] **5.10** Simulator, cold start: kill the app, run the same `openurl`. *Done when:* the app launches straight to Explore with the preview. *(Status: simulator: app terminated, openurl feed://: launches straight to Explore with the preview card)*
- [x] **5.11** The same link twice in a row. *Done when:* the second time also runs `add-feed` (the param was cleared). *(Status: simulator: the same link twice in a row ran add-feed once each time (count 1 and 1), so the param is cleared)*
- [ ] **5.12** Device: Safari → `https://www.sciencealert.com/feed` → Open → Follow, warm and cold. *Done when:* the feed is followed and its items appear in the timeline. **→ M3** *(Open: the Safari path needs the phone. Follow and the timeline were checked on the simulator (Follow then Following, timeline shows the feed))*

### 6. Release → M1, M2, M3

- [x] **6.1** Remove `jwt_expiry = 60` from `supabase/config.toml` and any debug logging. *Done when:* `git diff supabase/config.toml` is empty. *(Status: jwt_expiry and the config.ts local URL reverted with git checkout; git diff on both is empty; local stack restarted without the 60 s setting)*
- [x] **6.2** `pnpm typecheck && pnpm test && pnpm deno:check`. *Done when:* all pass. *(Status: typecheck clean, 36 test files and 448 tests pass, deno check passes)*
- [x] **6.3** Commit the code in reviewable pieces (session; dates; timeline; small UI; feed links) and push. *Done when:* CI is green on `master`. *(Status: six commits on branch phase-1-polish (pushed); CI green on the branch. Merging to master is left to you)*
- [x] **6.4** Apply the migration to the hosted project: `supabase db push` (the CLI is linked to it; `ENV_FILE` is only for the `pnpm` scripts). *Done when:* `supabase migration list` shows `20261124000008` applied remotely. *(Status: supabase db push --remote (the CLI defaults to the local stack without --remote): 20261124000008 applied, local and remote lists match; dry run showed it was the only pending migration)*
- [x] **6.5** `supabase functions deploy add-feed` and `supabase functions deploy worker` (both import core). *Done when:* both show the new version in the dashboard, and `ENV_FILE=.env.hosted pnpm worker:status` afterwards is healthy. *(Status: supabase functions deploy add-feed and worker with --yes (the CLI asks for consent in agent runs): both deployed, add-feed at version 3; ENV_FILE=.env.hosted pnpm worker:status --days 1: 0 worker errors, 0 overdue, health ok 89)*
- [x] **6.6** Surface check from AGENTS.md with the anon key. *Done when:* every listed call behaves as listed (nothing in this work should change it). *(Status: anon key against the hosted project: GET feeds and feeds_public 200; POST feeds 401; rpc ingest_feed, claim_due_feeds, record_fetch, move_feed_url, allow_discover 404 and worker_status 401; GET feed_aliases, requested_domains, bookmarks 401)*
- [ ] **6.7** Repeat row 1 of §1 Verify on the hosted project with the real one-hour expiry (debug build pointed at hosted: follow, wait more than an hour, airplane mode, relaunch). *Done when:* same user, same follows. *(Open: not run. It needs more than an hour of waiting and a test guest on the production project; the logic is covered by 1.6 with a 60 s token. 7.1 on your TestFlight build is the real-expiry check)*
- [ ] **6.8** `sh scripts/testflight.sh`. *Done when:* `** EXPORT SUCCEEDED **`, and the build leaves "Processing" in App Store Connect. *(Open: archive succeeded (build 202611242332, in .build-logs/BetterRSS.xcarchive) but the export and upload fail with 'Failed to find an account with App Store Connect access for team QNDF79AF4R'. Sign in again under Xcode, Settings, Accounts, then run: cd apps/mobile/ios && xcodebuild -exportArchive -archivePath ../../../.build-logs/BetterRSS.xcarchive -exportOptionsPlist ExportOptions.plist -exportPath ../../../.build-logs/export -allowProvisioningUpdates)*
- [ ] **6.9** (you) Add the build to the Alpha group (and Friends if they're on it), install on your phone over the previous TestFlight build (don't delete the app: this checks that an existing guest survives the update). *Done when:* installed, and your follows are still there. **→ M4**

### 7. Device acceptance on the TestFlight build → 6.9

- [ ] **7.1** (you) Alpha item 1 "Done when": follow feeds, airplane mode or "Very Bad Network", restart the app. *Done when:* still the same user with the same subscriptions.
- [ ] **7.2** (you) Alpha item 2: Safari → `https://www.sciencealert.com/feed` → Better RSS opens ready to follow. *Done when:* followed in one tap after the app opens.
- [ ] **7.3** (you) Alpha item 3: add a blog that posted in the last two days. *Done when:* real ages ("5h", "1d", "2w"), placed by date; nothing labelled "Just now" unless it really is.
- [ ] **7.4** (you) Alpha items 4, 6, 7, 8: no .com key; tapping Feed scrolls up; everything shows pressed feedback; the reader-or-browser icon matches where the tap lands. *Done when:* all four pass.
- [ ] **7.5** (you) Alpha item 5: a fresh guest (delete the app and reinstall) follows one feed. *Done when:* only that feed is in the timeline; unfollowing it brings the starter feeds back.
- [ ] **7.6** PostHog, 24 hours after release: `session_lost` count, `guest_start` count against installs, and a check that no new event property holds a title or a URL. *Done when:* the numbers are in `alpha-notes.md` under "PostHog review". **→ M5**

### Z. Wrap-up → 7.6

- [ ] **Z.1** `alpha-notes.md`: mark items 1–8 done with the build number (item 4 and 8 note that their other halves are in Phase 2). *Done when:* edited.
- [x] **Z.2** `AGENTS.md`, under `apps/mobile`: "Requests without a user session fail in `lib/supabase.ts`; the app never calls the Data API as `anon`." *Done when:* added, since it's a rule a future change could silently break. *(Status: added to the apps/mobile line in AGENTS.md)*
- [x] **Z.3** `phase-2-carryover.md`: add anything this work deferred: mutation `retry` for saves and follows (§1), restoring a session after a non-network rejection if `session_lost` is non-zero (§1), the first-launch race for feed links (§2), and a Share extension if 5.1 failed. *Done when:* nothing deferred is untracked. *(Status: phase-2-carryover.md has the mutation retry, the session restore, the first-launch feed-link race, and the declarative schema sync and CLI flag notes. No Share extension entry yet: 5.1 hasn't failed)*
- [ ] **Z.4** Tick every box in this list, each with a `*(Status: …)*` note. *Done when:* none open.
- [ ] **Z.5** Keep logging in `alpha-notes.md`; the Phase 1 exit test (two weeks of daily use, `03-phase-1-plan.md` 12.3) continues on this build. If item 1 happens again, the two weeks restart. *Done when:* noted at the top of `alpha-notes.md`.
