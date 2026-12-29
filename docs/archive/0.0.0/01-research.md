# 01 — Research: what `00-goal.md` specifies, how it fits together, and what it leaves open

Source: `docs/00-goal.md` (read in full). Written 2026-11-20. The repo has no code yet, only this doc.

This report does three things:

1. **Restates the design** as one connected system: what each part does, the exact rules it uses, and how the parts depend on each other.
2. **Works through the specifics**: the formulas, heuristics and thresholds, with worked examples where the behavior isn't obvious.
3. **Lists findings**: contradictions, ambiguities, gaps (some of them security gaps), and claims to check, each with a recommended resolution.

Sections 1–10 describe what the doc says. Sections 11–14 are my analysis. When I add something the doc doesn't state (a derived schema, for example), it is labeled **derived**.

---

## TL;DR

- **The product**: a calm, chronological RSS reader with discovery. The thesis is "Apple Notes-level simplicity." The niche is the gap between calm readers that have no discovery (NetNewsWire, Current, Reeder, feeeed) and smart readers whose discovery is noisy (Feedly, Folo).
- **The core architectural move**: one server worker fetches and parses every feed, and every client reads from a **shared public catalog** (feeds, items, topics, rankings). Each user has a **private library** (follows, saves, prefs, position) protected by RLS. The phone never parses XML. This one decision fixes V1's slow launches, broken web build, missing health tracking and missing sync.
- **Simplicity is a design rule.** It shows up as: no unread counts, no onboarding, guests who can do everything, two buttons per card, tags that are optional, and an algorithm that only exists in Explore.
- **The three hardest technical pieces**: (a) the feed pipeline (discovery, adaptive scheduling, cleanup, health), (b) guest→account identity linking, (c) recommendations and categories that start from nothing.
- **Most important findings** (detail in §11–12):
  1. `sort_at` combined with position-based "new since last time" will quietly **hide late-arriving items** below the divider. The doc's own explanation of `sort_at` also contradicts the formula.
  2. `merge_guest(guest_id)` as written is an **authorization hole**: any caller could take over any guest's data.
  3. `extracted_html` sitting in a world-readable catalog turns on-demand extraction into **public republishing**. This works against the copyright stance.
  4. Server-side fetching of pasted URLs needs **SSRF and abuse protection**. The doc doesn't mention it.
  5. **Tags and folders** are never defined as separate concepts, and the doc is inconsistent about where they appear.
  6. Title cleanup will **collapse every feed from one publisher to the same name** ("New York Times" ×20).
  7. The health states overlap, and the Library dot and the feed page disagree about which states get shown.
  8. Apple never provides a profile photo. Account deletion needs an Apple refresh token that has to be captured on purpose at sign-in.

---

## 1. Product thesis and principles

| Principle | How it shows up in the spec |
|---|---|
| "As perfect as Apple Notes": simple purpose, architecture, design and implementation | Every screen has one obvious action. Taglines, helper text and secondary labels are cut. "If a screen needs them to make sense, fix the layout." |
| UX + DX + AX at once | Guardrails: one module per concept, schema as code, pure tested core, AGENTS.md, typed routes, IDs in URL params. |
| Chronological, no engagement algorithm | Timeline is newest-first only. Similarity is used only in Explore, category sorting and a feed page's similar feeds. |
| Nothing is owed | No unread counts, badges or "mark all as read." One saved position per timeline. |
| No lock-in | Content opens in the browser when it should. OPML import and export. Standard share sheet. |
| Not social | Avatar is "a little charm." No reposts, no user feeds, no public profiles. |
| Honest about storage | "Follows and saves, never reading history beyond position." Analytics never contain article titles or URLs. |
| Collect every feed in the world | Anything discovery finds joins the shared catalog. "Most requested" domains with no feed get tracked. |

**Positioning claim:** "the calm reader with discovery." No competitor in the table offers both.

---

## 2. Users and roles

| Role | Capabilities | Notes |
|---|---|---|
| Guest | Everything a reader can do: scroll, read, bookmark, favorite, follow | A real anonymous Supabase user (`is_anonymous` JWT claim, `authenticated` role). |
| Reader | Above, plus a durable account, password reset and self-deletion | Email+password, Google or Apple. Username (unique, lowercase, 3–20 chars) and nickname (free text). |
| Content creator | No account type or in-app powers | Served by the website: "how to make sure your blog works," plus a feed checker that runs the app's discovery code. |
| Admin | Supabase access | Edits go to **override columns** that win over fetched values, because the pipeline rewrites feed fields on every fetch. Can pin or reject topic tags, demote feeds from Explore, and view full health lists. |

---

## 3. The app, screen by screen

### 3.1 Shell
- **Bottom tabs:** Feed · Explore · Library, built as custom tabs in Spotify's style.
- **Top bar:** avatar on the left (opens Profile), title in the center, and one control on the right: **Aa** on Feed, **Sort** on Library. Explore's right control isn't specified.
- **Gestures:** long-press any card for a native context menu (Share, View feed, Copy link). Swipe back from anywhere in the reader.
- **Orientation:** portrait and landscape.

### 3.2 First launch
- The app opens straight into a **guest Feed of the most popular feeds**. No carousel, no sign-up wall.
- The first screenful mixes in a few **inline Follow cards** from popular topics (as feeeed does). After the first follow, the timeline "quietly reshapes around it."
- On a warm cache, real cards appear in under a second. On an empty cache, a short **"building your feed"** state shows (as in Current).
- A guest's Profile shows one line, *Sign up to keep your feeds*, with **Sign up** and **Log in**.

### 3.3 Auth screens
| Screen | Contents | Error display |
|---|---|---|
| Sign up | Email + password (show/hide), Google, Apple, then a second screen for username + nickname | Alert |
| Log in | Email, password, Google, Apple, "Forgot your password?", Log in button with spinner, link to sign up | Inline under the inputs **and** a notification at the top |
| Forgot password | Email, Send, then a "Check your email" screen | — |
| Later | 2FA in Settings | — |

After sign-up, everything the guest did carries over and the user lands back on Feed.

### 3.4 Feed
- One merged, newest-first timeline of everything followed (articles, videos, podcasts, social).
- **Pull to refresh** syncs from the server and asks the worker to prioritize the user's feeds. It does **not** refetch the web from the device.
- **Tag chips** appear above the timeline only if the user has tags, and Settings can turn them off. A chip filters the timeline to that tag's feeds.
- **Article card:** `Publication · 5m` on one line, then the title, a two-line description, and the image. Relative age formats: "Just now", "5m", "3h", "2d", "1y".
- **Two buttons:** bookmark and favorite. Tapping the publication name opens the feed page. Share lives in the context menu and the reader toolbar. That takes the card from four buttons to two without losing a function.
- **Save feedback:** the icon fills immediately with a 150 ms scale-and-fill and a light haptic. Tapping again removes it. The two actions use different icons, never just different colors.
- **Media cards by feed kind** (Folo-style): video gets a 16:9 thumbnail plus duration. Podcast gets title plus play time. Social shows the text first, with no title row.

### 3.5 Reader and the Aa sheet
- Tapping an article opens the in-app reader. One control opens the original in the in-app browser. Media items open to a player card instead of extracted text.
- The **Aa sheet** is modeled on Apple Books, cut down to:
  - Size: A / A, one point per step
  - Theme: White, Paper, Grey, Night. Night follows dark mode when Appearance is System.
  - Font: 3 serif + 3 sans, previewed in place
  - Spacing: one row (line and letter spacing). Word spacing and margins stay automatic.
  - Appearance: Light · Dark · System
- The Aa size also sets the **timeline's** text size.

### 3.6 Explore and search (one tab)
- Default view: App Store-style rows, each with **See all**: Categories, Similar (Popular for guests), Random, Popular. No subtitles.
- **Feed card:** image or letter-colored placeholder, title, short description, Follow. Follow flips to Following immediately.
- **Category page:** feeds sorted by similarity, then popularity.
- **Typing** switches to live results: feeds first, then topics. Feeds match on title, URL, description or any metadata.
- **Pasting a URL** runs discovery. A skeleton card shows first, then one preview card (image, title, description, Follow). Any feed found joins the catalog.
- **No feed found:** one specific line, e.g. *example.com doesn't publish a feed*. The domain is counted toward "most requested." Open RSS is a possible later fallback.
- Every result list ends with a help row: **What is RSS? → betterrss.app**.

### 3.7 Feed page
- Header (image, title, description, Follow/Following), all of the feed's articles, and **"Readers of X also follow…"**.
- Health is shown only when it affects the reader: **Failing**: *Not updating since Tuesday*. **Gone**: *This feed has stopped · Unfollow*. The admin sees the full list.

### 3.8 Library
- Segments: **Feeds · Bookmarks · Favorites**.
- Feeds are listed A–Z, with tags and folders as optional groups editable by swipe. A **warning dot** marks a feed whose health isn't ok.
- **Bookmarks** mean read later. They download for offline reading.
- **Favorites** mean "I loved this." They feed recommendations and make a personal anthology.
- Bookmarks and Favorites are newest first, with pull to refresh.

### 3.9 Explaining RSS
The answer appears where the question comes up: in the no-feed line and the What is RSS? row. The website explains RSS to readers and to publishers, and has a feed checker built on the same discovery code.

---

## 4. Architecture

### 4.1 Shape

```
            ┌────────────────────────── Supabase ───────────────────────────┐
            │                                                               │
 pg_cron ──►│  enqueue due feeds ──► pgmq queue ──► Feed worker (Edge Fn)   │
            │                                        │ conditional GET      │
            │                                        │ parse (feedsmith)    │──► publishers
            │                                        │ clean / dedupe       │    (HTTP)
            │                                        ▼                      │
            │   CATALOG (public read; worker+admin write)                   │
            │     feeds · items · topics · feed_topics · feed_similar ·     │
            │     recommendations(?) · aliases · requested_domains          │
            │                                                               │
            │   LIBRARY (private, RLS per user)                             │
            │     follows · folders/tags · bookmarks · favorites ·          │
            │     ignores · reading_state · preferences                     │
            │                                                               │
            │   RPCs: discover(url) · follow · get_timeline · merge_guest · │
            │         prioritize_my_feeds · ...    Edge Fn: delete_account  │
            │   Nightly pg_cron: recommendations, feed_similar, topics      │
            └───────────────────────────────────────────────────────────────┘
                         ▲ reads parsed items        │ small writes
                         │                           ▼
            React Native app: TanStack Query (persisted to MMKV) + Zustand (UI)
                              WebView reader · PostHog
```

### 4.2 Invariants the doc sets
1. **The phone never parses XML.** Clients read items the server already parsed.
2. **Each feed is fetched once per interval, no matter how many people follow it.**
3. **The catalog is public-read.** Only the worker and the admin write to it.
4. **The library is private.** RLS per user. Clients write only small facts: follow, unfollow, bookmark, favorite, ignore, position, preferences.
5. **A write that spans two tables is one RPC.** The data is normalized from the start.
6. **Admin overrides always win** over fetched values and over AI or crowd topic assignments.
7. **Moderation applies only to what Explore promotes.** Reading any feed by URL stays open.
8. **The timeline is never ranked.** Similarity lives in Explore, category sorting and similar feeds only.
9. **Discovery runs on the server only**, as one implementation shared by every client and the website's feed checker.

### 4.3 Why this fixes V1
| V1 pain | V2 mechanism |
|---|---|
| Slow launches; fetching on the device | Server parses; client renders from the persisted cache first |
| Broken web build (CORS) | Server-side fetch and discovery |
| No feed health | The worker sees every response and computes health |
| No sync or read state | Server library plus `reading_state` |
| Hacky state for follows and saves | TanStack Query optimistic mutations with a persisted queue |
| Ugly titles, character codes | Cleanup pipeline plus admin overrides |
| Hand-tagging overload | AI topics for the cold start, then crowd topics, with reporting |
| Discovery weak at launch | Popular, Random, Categories, Similar, inline Follow cards, URL autodiscovery |
| Expo pain | Bare React Native CLI |
| Missing analytics | PostHog from Phase 1 with a fixed event list |

---

## 5. The feed pipeline in detail

### 5.1 Sources
RSS, Atom and JSON Feed, plus YouTube, podcasts, Reddit, newsletters and social (Mastodon, Bluesky). GitHub releases count too.

### 5.2 Discover (input → feed)
1. **Normalize**: add `https://`, lowercase the host, strip tracking params and trailing slashes.
2. **Catalog lookup** by normalized URL, site URL or known alias. On a hit, return the existing feed with no fetch.
3. **Fetch**. If the response is a feed, done. If it's HTML, read `<link rel="alternate">` for RSS, Atom and JSON Feed, then probe `/feed`, `/rss`, `/atom.xml`, `/index.xml`.
4. **Platform rules:**

| Platform | Rule | Phase |
|---|---|---|
| YouTube | `youtube.com/feeds/videos.xml?channel_id=…`. Resolve `@handle` → channel ID | 1 |
| Reddit | Append `.rss` | 1 |
| Substack | `/feed` | 1 |
| Mastodon | `@user.rss` | 5 |
| Bluesky | `/profile/handle/rss` | 5 |
| GitHub | `releases.atom` | 5 |

5. On success the feed joins the catalog. On failure the domain goes into a "most requested" count and the user sees a one-line message.

Analytics: `add_feed_attempt {input_kind, result: found|discovered|no_feed|error}`.

### 5.3 Schedule
| Rule | Specifics | Source of idea |
|---|---|---|
| Conditional GET | `If-None-Match` / `If-Modified-Since`, **plus a content hash**, because some servers change the ETag without changing content | SparkleMuffin |
| Adaptive interval | Average update gap over the last week, clamped to [5 min, 24 h]. Floor raised to 15 min for feeds with "few" followers. Honor `ttl` and `Cache-Control` | Miniflux `entry_frequency` |
| Jitter | Randomize each interval so fetches don't stampede | Windows RSS platform "salt" |
| Per-host politeness | Concurrency cap per host. On 429, pause that host for the rest of the cycle | Current |
| Timeouts | 10 s connect, 20 s total | — |
| Pull-to-refresh | Asks the worker to prioritize the caller's feeds | — |
| WebSub (later) | Subscribe to advertised hubs and receive pushes | Feedly, NewsBlur |
| Cost control | Skip feeds with no followers in 30 days | Risks table |

### 5.4 Clean up
- **Feed titles** (item headlines are never touched): split on `|`, `–`, `—`, `:`. Drop segments that repeat the domain or say "RSS", "Feed" or "Most Popular". Keep the shortest segment that names the publication.
  - Worked example: `newyorktimes.com | New York Times | RSS Feeds | Most Popular` → segments `[newyorktimes.com, New York Times, RSS Feeds, Most Popular]` → drop 1 (domain), 3 (RSS), 4 (Most Popular) → **New York Times**.
- **Character codes**: decode entities with a real decoder, then sanitize HTML against an allow-list. "No hacks."
- **Image priority**: `media:content` / `media:thumbnail` → `enclosure` → first `<img>` → the feed site's `og:image` → letter placeholder.
- **Dates**: never drop an item.
  ```
  published_at  = parsed date ?? updated date ?? null
  first_seen_at = now()
  sort_at       = least(coalesce(published_at, first_seen_at), first_seen_at)
  ```
  Simplified: `sort_at = min(published_at, first_seen_at)`, or `first_seen_at` when there is no date.

  | Case | published_at | first_seen_at | sort_at | Effect |
  |---|---|---|---|---|
  | Normal, seen promptly | 10:00 | 10:05 | 10:00 | correct |
  | Future-dated (bad clock) | +3 days | now | now | can't pin the top ✔ |
  | No date | null | now | now | treated as new |
  | Backdated / back catalog of a newly added feed | 2019 | now | 2019 | lands deep in the timeline |
  | Late fetch (worker lag, feed published 6 h ago) | −6 h | now | −6 h | lands **below** items the user has already seen (see Finding F1) |

- **Dedupe key**: GUID, else canonical link, else hash(title + date + summary).

### 5.5 Health
| State | Rule |
|---|---|
| ok | Fetched within 2× its interval |
| slow | Consistently over 10 s |
| failing | ≥ 3 consecutive errors |
| gone | 404/410 for 7 days |

A 301 rewrites `feeds.url` automatically. The app shows a status only when it isn't ok.

### 5.6 Reader content
- If the feed's `content:encoded` is over ~150 words, use it.
- Otherwise run **Defuddle server-side** when the item is first opened or saved. Store `extracted_html` and a score, and fall back to the feed content when the score is poor. Per-site overrides are allowed. (This is Current's approach.)
- **Rendering**: a WebView with a local HTML template and CSS variables (font, size, theme, spacing). This handles tables, code, footnotes and embeds, and makes the Aa sheet easy.
- **Copyright care**: fetched on demand for the reader who opened it, cached for a limited time, always linked to the source. Legal review before launch.
- Phase 1 ships only the `content:encoded` path, else the in-app browser. Extraction arrives in Phase 3.

---

## 6. Derived data model (**derived**, not in the doc)

The doc names several tables and columns: `feeds.url`, `feed_topics(source, weight)`, `feed_similar`, `reading_state`, `subscriptions(feed_id)`, `extracted_html`, override columns. Filling in the rest so the implications are visible:

```
-- CATALOG (public read)
feeds(id, url UNIQUE, site_url, kind[article|video|podcast|social],
      title_fetched, title_clean, title_override,
      description_fetched, description_override,
      image_fetched, image_override,
      etag, last_modified, content_hash,
      interval, next_fetch_at, last_fetch_at, last_success_at,
      consecutive_errors, gone_since, avg_fetch_ms, health,
      follower_count, explore_eligible, moderation_status, created_at)
feed_aliases(url PK, feed_id)              -- old URLs after 301, site URLs
items(id, feed_id, item_key, title, summary, content_html, link, image,
      media_duration, published_at, first_seen_at, sort_at,
      extracted_html?, extract_score?, extracted_at?,
      UNIQUE(feed_id, item_key))
topics(id, name, parent_id, status[active|merged|rejected], merged_into)
feed_topics(feed_id, topic_id, source[ai|crowd|admin], weight, assigned_at, pinned)
feed_similar(feed_id, similar_feed_id, score)
requested_domains(domain PK, count, last_requested_at)

-- LIBRARY (RLS: user_id = auth.uid())
profiles(user_id PK, username UNIQUE, nickname, avatar_url)
follows(user_id, feed_id, created_at)      -- doc also calls this "subscriptions"
tags(id, user_id, name) ; feed_tags(user_id, feed_id, tag_id)  -- see F5
bookmarks(user_id, item_id, created_at)
favorites(user_id, item_id, created_at)
ignores(user_id, feed_id, created_at)
reading_state(user_id, timeline_key, top_sort_at, top_item_id, updated_at)
preferences(user_id PK, font, size, theme, appearance, chips_enabled, ...)
recommendations(user_id, feed_id, score, computed_at)  -- private: reveals follows
```

What this exposes:
- The **effective** value of any field is `coalesce(override, clean, fetched)`. A view (`feeds_public`) should own that rule so no client or query re-implements it.
- `recommendations` is per user and computed from the follows of similar users, so it belongs under RLS even though the doc lists "ranking" in the catalog.
- The item dedupe key has to be scoped **per feed** (`UNIQUE(feed_id, item_key)`). GUIDs are not globally unique.
- Timeline query: keyset pagination on `(sort_at DESC, id DESC)` over `items JOIN follows`, with an index on `items(feed_id, sort_at DESC)`, served by one `get_timeline(cursor, tag?)` RPC that sits behind the single `useTimeline()` hook.

---

## 7. Algorithms in detail

### 7.1 Recommendations (Phase 4)
```
w(f)      = 1 / log(2 + follower_count(f))
sim(u,v)  = Σ_{f∈S_u∩S_v} w(f) / sqrt( Σ_{f∈S_u} w(f) · Σ_{f∈S_v} w(f) )
neighbors = top 50 users by sim (sharing ≥ 1 feed)
score(f)  = Σ_{v ∈ neighbors, v follows f} sim(u,v)      for f ∉ follows(u) ∪ ignores(u)
keep top 100; nightly via pg_cron
```

Properties worth knowing:
- This is cosine similarity on vectors whose entries are `√w(f)`, so `sim ∈ [0,1]`.
- **The log base doesn't matter.** Changing the base scales every `w` by the same constant, which cancels between numerator and denominator. `score` is a sum of `sim`s, so it doesn't depend on the base either.
- **The weighting is mild.** n=10 → 0.40, n=100 → 0.22, n=10,000 → 0.11 (natural log). A niche feed counts only about 4× more than a huge one.

Worked example (natural log). Feeds: A has 10,000 followers, B 50, C 5, D 20, E 5. So w(A)=0.109, w(B)=0.253, w(C)=0.514, w(D)=0.324, w(E)=0.514.

| Pair | Shared | Weighted sim | Unweighted cosine |
|---|---|---|---|
| u={A,B,C}, v={A,B,D} | A,B | 0.362 / √(0.876·0.685) = **0.467** | 0.667 |
| u={A,B,C}, x={A,E} | A only | 0.109 / √(0.876·0.623) = **0.147** | 0.408 |

Sharing only the big feed loses 64% of its similarity. Sharing a mid-size feed as well loses 30%. The weighting does its job: overlap on big feeds counts for less.

**Rotation**: each day, draw the visible set by weighted sampling without replacement, `key = random()^(1/score)` (the Efraimidis–Spirakis A-Res method), seeded by user id + date. The order holds for the whole day and changes overnight. Higher scores show up more often.

**Cold start**: under 3 follows, show popular feeds from the topics of the user's feeds. Guests see popular feeds overall. Phase 4 starts only "once enough users follow 3 or more feeds."

**Item-item** (`feed_similar`) powers "Readers of X also follow…". It's cheaper, more stable and easier to explain.

### 7.2 Categories (AI first, then crowd)
- **Cold start (Phase 2):** for each new feed, embed title + description + last 10 item titles. A small LLM picks from the existing topics or proposes a new one. Stored in `feed_topics` with `source='ai'` and a weight.
- **Crowd (Phase 5), Feedly's method:**
  1. Build a matrix: normalized folder/tag name × feed, where each cell is the number of users who filed that feed under that name.
  2. Drop "trash" names (like "My favorites") whose peak-height-to-footprint ratio is low.
  3. Merge synonyms whose normalized rows are close by Jensen–Shannon divergence.
  4. Build the hierarchy: a topic is a child of another when its feeds are a subset of the parent's.
  5. Rank feeds within a topic by relevance (the share of that feed's placements that fall in this topic), then followers, then engagement.
- **Handover:** crowd weights take over from AI weights as data grows.
- **Reporting (V1's lesson):** every assignment carries source, weight and timestamp. The admin view lists new topics, merges and low-confidence tags. Admin pin or reject always wins.

### 7.3 Search
Postgres full-text search plus `pg_trgm` over title, URL, description and topic names, ranked by match, then follower count. Embedding similarity for topic search comes once vectors exist (Phase 5).

---

## 8. Read state: "new since last time"

- One `reading_state` row per (user, timeline). A timeline is the main feed, each tag or each feed page. The row stores the `sort_at` of the top item the user has seen.
- On open, the app restores that position and draws a thin divider above it, labeled only "New since last time."
- No per-item unread rows, so no badge, no "mark all as read," and no table that grows with every article.
- Escape hatch if users want seen items hidden: an age filter later (as Reeder did).

---

## 9. Identity, guests, compliance

- **A guest is an anonymous Supabase user** with a real `user_id`, the `authenticated` role and `is_anonymous` in the JWT. The same RLS applies. Policies that need a real account check `is_anonymous`.
- **Sign up = link an identity to the same id**, so no data moves.
- **Two cases still need code:**
  1. A guest logs into an existing account → `merge_guest(guest_id)` moves subscriptions, saves and folders, skips duplicates, then deletes the guest.
  2. Linking native Google/Apple sign-in to an anonymous user has known friction → a one-day spike in Phase 0 decides between "link" and "merge."
- **App Store:**
  - Guideline 4.8: shipping Google means shipping Sign in with Apple.
  - Deletion must start in the app and be easy to find, and Apple tokens should be revoked. An Edge Function using the service key revokes the Apple token, deletes the user (cascading through the library) and recounts followers.
- **Housekeeping:** anonymous sign-ins are rate-limited per IP. A weekly job deletes guests idle for 90 days with no saves.

---

## 10. Client state, offline, analytics, stack

### 10.1 The "Notes feel"
"Open instantly, never lose data, one obvious thing to do."
- **Instant open:** the persisted TanStack cache (MMKV) holds the last 200 timeline items, the library and preferences. The app renders from it before any network call, then refetches.
- **Never lose data:** every write is optimistic, queued while offline, and retried. The doc notes that TanStack's per-query persister doesn't persist `setQueryData`, so mutations must be persisted, or written through to the persister.
- **Offline bookmarks:** saving downloads the reader HTML and lead image to the device.
- **Upgrade path:** PowerSync (synced SQLite) if the whole timeline needs to work offline. The `useTimeline()` hook isolates screens from the switch.

### 10.2 Analytics (PostHog)
| Question | Events |
|---|---|
| Why isn't my feed available? | `add_feed_attempt {input_kind, result}` + most-requested no-feed domains |
| Does discovery work? | `follow {source: explore_popular|random|similar|category|search|inline|url}` |
| Is the reader good enough? | `article_open {mode, extract_score}`, `reader_to_browser` |
| Do recs help? | `rec_impression`, `rec_follow`, `rec_ignore` |
| Do guests convert? | `guest_start`, `signup {method}`, guest age at sign-up |
| Retention | WAU readers, follows/user, saves/user |

Rules: no article titles or URLs in analytics. Session replay off.

### 10.3 Stack
| Layer | Choice | Fallback |
|---|---|---|
| App | Bare React Native CLI | — |
| Server state | TanStack Query + MMKV persistence | — |
| UI state | Zustand (theme, font, chips) | — |
| Backend | Supabase: Postgres, Auth, Queues (pgmq), Cron, Edge Functions, pgvector | — |
| Worker | Edge Function consuming pgmq, triggered by pg_cron | Node container, Supabase Compute, Cloudflare |
| Parser | feedsmith | react-native-rss-parser, rss-parser, node-feedparser |
| Extraction | Defuddle (server) | — |
| Analytics | PostHog | — |
| AI | Embeddings + small LLM, called from the worker | Cloudflare |

### 10.4 Guardrails
- One module per concept; screens only render.
- Schema as code (declarative migrations, RLS, seed data), generated types, TypeScript throughout.
- A pure, fixture-tested core package (parsing, merging, ranking, HTML cleaning, relative dates, image choice).
- One tokens file.
- Only the anon key reaches the client.
- README + AGENTS.md. Small files, typed routes, IDs in URL params. Supabase MCP in development.
- Chronological timeline. No unread counts.

---

## 11. Build order: dependency view

| Phase | Theme | Ships | Depends on | Exit test |
|---|---|---|---|---|
| 0 | Foundations | Repo guardrails, CI, core package with V1's ~70 feeds as fixtures; spikes: Edge Function worker limits, guest↔Apple/Google linking, Defuddle runtime | — | One command turns any URL into clean, deduped items in Postgres |
| 1 | "It reads" (alpha) | Worker (discovery, scheduling, health; YouTube/Reddit/Substack rules), seed catalog + override columns, guest session, follow-by-URL, timeline, basic reader, bookmarks/favorites, PostHog | 0 | Daily use for 2 weeks; worker runs a week unattended |
| 2 | "It finds" (beta, 50–200) | Explore Popular/Random, AI categories + admin queries, moderation gate, search + help row + no-feed logging, feed page, accounts, delete account, folders/tags, website v0 | 1 | Guests sign up; most pasted URLs resolve; new users find something to follow without help |
| 3 | iOS 1.0 | Extraction + legal review, Aa sheet, new-since-last-time, health UI, tag chips, offline bookmarks, YouTube cards, polish, OPML, App Store check | 2 | Legal done, rare crashes, known worker cost per 1k feeds |
| 4 | 1.1 "It knows you" | Similarity recs, Similar row, "Readers of X also follow," rec Follow cards, favorites as a signal, rec_follow vs rec_ignore | Enough users with ≥3 follows | — |
| 5 | 1.2 "Crowd-sourced" | Crowd categories, topic search with embeddings, WebSub, podcast/social cards, Mastodon/Bluesky/GitHub rules | Folder/tag data volume | — |
| 6 | Reach | Android, web, creator docs + feed checker, 2FA, Open RSS, PowerSync | — | — |

The ordering mostly holds together. Three things are easy to miss:
- Folders/tags ship in Phase 2 *specifically* so crowd data starts accumulating early. That makes the folder/tag data model a **Phase 2 schema commitment** that Phase 5 depends on. It has to be right the first time (see F5).
- The Phase 0 worker-runtime and Defuddle spikes decide the **hosting topology** for the rest of the project. If either fails, the Node container becomes the worker host, and extraction probably goes there too.
- The guest-linking spike decides whether sign-up is "link identity" (zero data movement) or "always merge." That determines how much `merge_guest` has to do.

---

## 12. Findings: contradictions, ambiguities, gaps

Severity: **High** = breaks correctness, security or a core promise. **Medium** = will cause rework or UX confusion. **Low** = polish or editorial.

### Correctness and data

**F1 (High): Late-arriving items get hidden below "New since last time."**
`sort_at = min(published_at, first_seen_at)`, and `reading_state` stores the `sort_at` of the top item seen. Suppose a feed publishes at 09:00, the user opens the app at 10:00 (position = 10:00), and the worker only fetches that feed at 10:30 (worker lag, a 24 h interval, a 429 back-off). That item gets `sort_at = 09:00` and sits below the divider, so the user never sees it as new. Adaptive intervals of up to 24 h make this common, not rare.
The doc's explanation also contradicts the formula: "keeps backdated items from popping up deep in the timeline." The formula actually *puts* backdated items deep. (That's probably right for a newly followed feed's back catalog, but the sentence says the opposite.)
*Options:* (a) compute "new" from `first_seen_at > last_visit_at` instead of comparing `sort_at` to the position. (b) Use `sort_at = first_seen_at` when `published_at` is within some window (e.g. 48 h) before `first_seen_at`, and `min(...)` otherwise, so recent items appear when they arrive and old back catalogs still sink. (b) keeps a single sort key and matches the intent of both sentences. Either way, `reading_state` also needs a tie-breaker (`top_item_id`), because many items share a `sort_at` (bulk-imported or undated ones).

**F2 (Medium): Title cleanup makes all of a publisher's feeds share one name.**
NYT, the BBC and The Verge publish dozens of feeds. Dropping "Most Popular," "Technology" and similar segments turns them all into "New York Times," which can't be told apart in search, Library or Explore. The rule "keep the shortest segment that names the publication" is also undefined (how does the code know a segment names the publication?). Splitting on `:` mangles real names ("Star Wars: News"), and the ASCII hyphen ` - ` isn't in the delimiter list.
*Recommend:* split the result into `publication` + `section` (keep "Most Popular" as a section subtitle, not a title), split on `:` only when the result is not a single segment, add ` - `, and lean on admin overrides for the long tail. Also: V1 said a user "suggest a better title/photo" path was *necessary*, and V2 dropped it with no reason given.

**F3 (Medium): The health states overlap and their precedence is undefined.**
"Slow" and "failing" can both be true. "Ok" is defined by *fetch recency*, which is a property of the worker, while the others are properties of the feed. That means a worker outage or backlog would put a warning dot on every feed in every Library. "Consistently over 10 s" is undefined (how many fetches?). With a 20 s total timeout, a slow fetch can also count as a failure.
UI inconsistency: the feed page shows only Failing and Gone, but the Library dot shows for "health isn't ok," which includes Slow.
*Recommend:* precedence `gone > failing > slow > ok`. Define "ok" by the feed's own outcomes (last attempt succeeded or returned 304), not by worker recency. Show the dot only for failing and gone, matching the feed page. Keep `last_success_at` for the "since Tuesday" copy.

**F4 (Medium): The 301 rewrite has edge cases.**
- The new URL may already exist as another feed (unique conflict). The two feeds need merging: re-point follows, dedupe items.
- The old URL must go into `feed_aliases`, or discovery will create a duplicate the next time someone pastes it.
- Treat 308 the same as 301.
- An expired domain that 301s to a spam host would silently hijack followers. Consider requiring the redirect to be stable across N fetches, or staying on the same registrable domain, before rewriting.

**F5 (High for schema): Tags vs folders are never defined.**
The doc uses "tags and folders" together everywhere, but the lists don't agree:
- Library list (architecture): "follows, folders, bookmarks…", with no tags.
- `merge_guest` moves "subscriptions, saves and folders", with no tags.
- `reading_state` is per *tag*. Chips are *tags*.
- Crowd categories read "folder or tag name."

There is no difference in behavior anywhere. Two near-identical concepts go against the Notes principle and double the UI and schema.
*Recommend:* **one concept, tags** (many-to-many, feed↔tag). A Library group equals a tag and a chip equals a tag. OPML folders import as tags. Crowd categories read tag names. This is a Phase 2 schema decision that Phase 5 inherits.

**F6 (Medium): Two names for one table: "follows" vs "subscriptions."**
The architecture says follows. The recommendations section says `subscriptions(feed_id)`. `merge_guest` says subscriptions. Similarly, "saves" sometimes means bookmarks and sometimes bookmarks plus favorites (housekeeping: "no saves"). Pick one vocabulary for schema, code and analytics (AX benefits most).

**F7 (Medium): Item retention isn't defined.**
"No table that grows with every article" applies to unread state, but `items` itself grows with every article in the world-wide catalog, and the feed page promises "all the feed's articles." Decide a retention policy (e.g. keep N most recent per feed plus anything bookmarked or favorited). Bookmarks must keep their item alive, or deleting old items will break saved items.

**F8 (Medium): Cross-feed duplicates.**
The dedupe key prevents duplicates within one feed. The same article reached through two feeds (a site feed and a category feed, or Substack plus a custom domain) will show twice in the merged timeline. Decide whether to collapse on canonical link at timeline level. A cheap version: `DISTINCT ON (link)` in `get_timeline`.

**F9 (Low): `published_at` updates.**
State that `sort_at` is set once at insert and never changes. Otherwise edited items re-sort and break positions.

### Security and abuse (not covered by the doc)

**F10 (High): `merge_guest(guest_id)` authorization.**
After logging in, the caller's JWT belongs to the *account*, not the guest. A function that takes a bare `guest_id` lets any authenticated user pull in (and then delete) any guest's library. Guest IDs are UUIDs, but they leak (PostHog distinct IDs, logs).
*Recommend:* prove ownership. Before signing in, the client gets a short-lived, single-use merge token from the guest session (an RPC called as the guest). It then calls `merge_guest(token)` as the account. Also add the missing tables to the merge: tags, ignores, reading_state, preferences, with a rule for preference conflicts (account wins).

**F11 (High): SSRF and fetch abuse in discovery and the worker.**
The server fetches arbitrary user-pasted URLs. Required:
- Block private, loopback, link-local and metadata IP ranges, checked *after DNS resolution and again on every redirect*.
- Allow only http/https.
- Cap the redirect count.
- Cap the response size. Podcast feeds can be over 10 MB, and XML entity-expansion bombs exist, so confirm the parser doesn't expand external entities.
- Rate-limit `discover` per user and IP. Guests are cheap to create, and an unthrottled discover turns Better RSS into a free fetch proxy aimed at third parties.

The Risks table covers being polite to publishers, but not being weaponized against them.

**F12 (High): `extracted_html` in a public-read catalog.**
The catalog is readable by anyone holding the anon key. Storing extracted full text on `items` means anyone can bulk-download republished articles through the REST API. That contradicts "fetched on demand for the reader who opened it."
*Recommend:* put extraction in a separate table with **no** public SELECT policy, served through an RPC that requires a session, rate-limits, and enforces the TTL. Define the TTL ("limited time" is unspecified).

**F13 (Medium): Abuse of the moderation gate.**
"AI check + a few followers" can be gamed with anonymous accounts (IP rate limits help but don't stop it). Decide whether guests count toward `follower_count` for the gate, for Popular, and for similarity. Recommend: count only non-anonymous accounts (or accounts older than N days) toward the gate and Popular. Also: is **search** gated? The doc gates "Explore," but search lives in the Explore tab. If search returns unmoderated feeds, the adult/spam risk comes back through typing.

**F14 (Medium): WebView reader hardening.**
Beyond the allow-list sanitizer: disable JavaScript in the reader WebView (or use a strict CSP), intercept navigation so links open in the in-app browser, and block `file://` access other than the template.

**F15 (Low): Pull-to-refresh priority is a writable lever.**
"Ask the worker to prioritize your feeds" needs a floor (don't refetch a feed fetched in the last N minutes) and per-user rate limiting. Without them, a user could spam refresh and hammer publishers, defeating per-host politeness.

### Auth and platform facts

**F16 (Medium): Apple provides no profile photo.**
"The profile picture comes from Google or Apple." Sign in with Apple returns only name and email, and only on the first authorization. Apple users will always get initials. Also capture the name on first sign-in, because Apple won't send it again.

**F17 (Medium): Apple token revocation needs a stored refresh token.**
Revoking requires the Apple refresh token (or access token), obtained by exchanging the authorization code server-side at sign-in. As far as I know, Supabase Auth doesn't store this for you. Add a small "capture Apple auth code → exchange → store encrypted" step to sign-up. It belongs with the Phase 0 linking spike, since it touches the same flow.

**F18 (Low): Google Play deletion.**
Phase 6 says "Google Play's login and deletion rules." Specifically, Play requires an in-app deletion path **and** a web link where users can request deletion. The website v0 (Phase 2) could include that page from the start.

**F19 (Medium): Guest cleanup may delete real libraries.**
"Guests idle 90 days with no saves" deletes guests who *follow* feeds but never bookmarked anything, which describes most casual readers. A returning guest then has a dead session. Define "saves" (include follows?) and handle a deleted anonymous session on launch: create a fresh guest silently and show the popular Feed.

**F20 (Low): Username has no product use yet.**
There is no social surface, no public profile and no mentions, but sign-up adds a mandatory screen with a uniqueness check for a unique handle. Under the Notes principle, consider making the nickname optional and the username deferred. If kept, define the allowed characters (`[a-z0-9_]`?) and a reserved-word list.

### UX spec ambiguities

**F21 (Medium): What exactly is the guest's Feed?**
With 0 follows it shows "the most popular feeds." After the first follow, does it show *only* that one feed (thin, possibly empty for days) or popular plus followed? "Quietly reshapes around it" doesn't say. Recommend: popular plus followed until the user reaches ~3 follows (matching the rec cold-start threshold of 3), then followed only.

**F22 (Medium): Where does "Ignore" live?**
Recommendations depend on Ignore ("never shows again"), but the feed card has only Follow. Probably a context-menu item on feed cards in Explore. Also: is there an undo, and where are ignored feeds listed?

**F23 (Medium): Customization wording conflicts.**
- Project context: users "pick from… about six fonts, four colors, and light, dark or system." That sounds like a sign-up step, but sign-up has only username and nickname. The customization actually lives in the Aa sheet.
- "Four colors" could be the 4 reader themes (White/Paper/Grey/Night) or 4 accent colors (V1 had "one strong accent").
- How Theme and Appearance interact: if Theme = Paper and the system turns dark, what happens? Only Night's behavior is specified.

*Recommend:* four colors = four reader themes. Appearance chooses which theme applies in dark mode (Night). No accent picker.

**F24 (Low): Library's "Sort" has nothing to sort.**
Feeds are fixed A–Z, and Bookmarks and Favorites are fixed newest-first. Either define the options (Feeds: A–Z / recently updated; Saves: newest / oldest) or remove the control, as the Notes principle suggests.

**F25 (Low): The Similar row before Phase 4.**
Explore's default rows include Similar (Popular for guests). Until Phase 4, Similar would just repeat Popular. Hide it until recommendations exist. Phase 2's Explore lists only Popular and Random, but the Categories row (Phase 2 AI topics) isn't explicitly scheduled.

**F26 (Low): Relative-age formats have gaps.**
The spec lists "Just now", "5m", "3h", "2d", "1y" but not the 7 d – 1 y range. Suggest `w` for weeks under 5 and `mo` for months under 12, or switch to a short date ("Mar 4") after 7 days. Belongs in the pure core with tests.

**F27 (Low): No Settings screen is defined.**
Settings gets mentioned (chip toggle, 2FA), and deletion has to be "easy to find," but no screen lists its contents. Minimum: chips on/off, appearance (or point to Aa), OPML import/export, log out, delete account, What is RSS / Privacy / Terms.

**F28 (Low): Bookmark lifecycle.**
Is a bookmark removed when read, or only by tapping again? (Read-later apps usually archive.) The current spec implies manual removal only, which is fine but should be stated.

**F29 (Low): "Sources: newsletters" has no ingestion design.**
Substack has `/feed`, but email-only newsletters need an inbound email address per user (as Feedly and Readwise do). That is a large feature and a privacy surface. Either scope "newsletters" to Substack/Buttondown/Ghost feeds, or plan inbound email explicitly.

**F30 (Low): Feed metadata as a category source.**
The thesis says categories come from crowd naming "or from feed metadata," but the pipeline only describes AI plus crowd. `itunes:category` (podcasts) and RSS `<category>` are free, strong signals. Feed them to the AI tagger as hints.

**F31 (Low): Analytics enum gaps.**
`follow.source` lacks `feed_page` / `similar_on_feed_page` ("Readers of X also follow"), `opml`, and `rec_card` (inline rec cards in Phase 4). Add them before Phase 1 so the data stays continuous. Also store the no-feed domain list in Postgres (`requested_domains`), not PostHog, to keep analytics free of URLs.

**F32 (Low): Editorial duplication.**
The three paragraphs at the end of "Tech stack" (lines 288–292) duplicate "Takeaways" (lines 321–325) almost word for word. Delete the copy under Tech stack.

---

## 13. Technical claims to verify (mostly in Phase 0)

| Claim / dependency | What to check | Why it matters |
|---|---|---|
| Edge Function as the feed worker | CPU-time limit per invocation (around 2 s of CPU as I recall), wall-clock limit, memory. XML parsing is CPU-bound, so batch size per invocation decides feasibility. | Decides the worker host. The doc already plans this spike. |
| Defuddle on the server | Defuddle's Node entry point needs a DOM implementation (JSDOM-class). That is heavy and probably a poor fit for Deno Edge Functions. | Extraction probably needs the Node container even if fetching doesn't. |
| feedsmith | Coverage of RSS 0.9x/2.0, Atom, RDF, JSON Feed, the iTunes/media namespaces, **and OPML**. It can also parse OPML, so Phase 3 import/export needs no extra dependency. Also check behavior on malformed XML and entity handling. | One parser for feeds and OPML. |
| Reddit `.rss` from server IPs | Reddit throttles or blocks unauthenticated requests from data-center IPs. | A Phase 1 platform rule may fail in production. Test from Supabase egress. |
| YouTube handle → channel_id | Channel pages include `<link rel="alternate" type="application/rss+xml">` with the channel_id feed, so the generic HTML discovery step may cover `@handle` with no special code. | Fewer platform rules. |
| TanStack persistence | `experimental_createQueryPersister` (per-query) persists on fetch, not on `setQueryData`. `PersistQueryClientProvider` (whole client) persists everything and supports paused mutations, but resumed mutations need `setMutationDefaults` so their `mutationFn` exists after a restart. | This is how "never lose data" gets built. Pick one persister model. |
| Idempotent writes | Queued, retried mutations must be idempotent: upserts, client-generated IDs, "set" semantics (`bookmark(item, true)`) rather than toggles. | Retries must not flip state twice. |
| Rotation seeding | Postgres `setseed()` is session-wide, so per-user seeding inside one query doesn't work. Use a hash: `u = hash(user_id ‖ date ‖ feed_id) / 2^32`, `key = u^(1/score)`. | Correct, reproducible daily order. |
| Neighbor search cost | Total pair work is about Σ_f n_f². One seed feed followed by most users (likely, since guests start on popular feeds) makes it close to all-pairs. 20k users means ~200M pairs. | The nightly job may not "comfortably" fit. Skip feeds above a follower threshold when generating candidates, and only recompute active users. |
| Anonymous sign-in limits | Supabase's default per-IP rate limit, plus CAPTCHA (Turnstile/hCaptcha), which Supabase recommends for anonymous sign-ins. | Guest bloat and moderation-gate abuse. |
| Bare RN CLI and Phase 6 web | Web means wiring react-native-web by hand without a framework. Fine, but budget for it. | Phase 6 cost. |
| Bundled fonts | Licenses for six fonts, and identical rendering on iOS and Android (Android has no New York or SF). Bundle all six so both platforms look the same. | Cross-platform consistency. |
| Image hotlinking | Card images load straight from publishers, which reveals reader IPs to them and can be slow. An image proxy or cache (resizing too) is optional but helps the "instant" feel and the privacy story. | Performance and privacy. |

---

## 14. Decisions the author should make before Phase 0 or Phase 2

1. **Read-state rule (F1):** compare on `first_seen_at`, or use a windowed `sort_at`? (Recommendation: windowed `sort_at` plus an id tie-breaker.)
2. **Tags vs folders (F5):** merge into a single "tags" concept? (Recommendation: yes.)
3. **Naming (F6):** `follows` or `subscriptions`; `bookmarks`/`favorites` vs "saves."
4. **Do guests count** toward follower counts, Popular, the moderation gate and similarity? (F13)
5. **Guest Feed after the first follow** (F21).
6. **Extraction storage and TTL** (F12) and **item retention** (F7).
7. **Does search respect the Explore moderation gate?** (F13)
8. **Is the username required at sign-up?** (F20)
9. **Title model:** split publication and section? Bring back user title/photo suggestions? (F2)
10. **Scope of "newsletters"** (F29).

---

## Appendix A: Competitor ideas, one line each

| From | Taken | Not taken (what Better RSS does better) |
|---|---|---|
| Feedly | Crowd taxonomy from folder names, autodiscovery, similar sources | Stays a calm consumer reader, no business or threat-intel drift |
| Inoreader | Full-text search over items | Fewer knobs |
| NetNewsWire | Restraint; no unread "tyranny" | Has discovery |
| Reeder | Synced timeline position instead of unread counts; one timeline across media | Offers "new since last time" in place of mark-as-read |
| Current | Scored extraction with fallback, 429 host back-off, calm cold-start animation | Flat feed management, no drill-downs |
| feeeed | Inline follow suggestions, mixed media | Cross-device sync and a shared catalog |
| Readwise Reader | Library vs Feed split ("save to library" = bookmark) | For people who don't know RSS, not power users |

## Appendix B: Specific numbers in the spec

| Value | Where |
|---|---|
| < 1 s | Cold start from cache |
| 150 ms | Save animation |
| 3–20 chars, lowercase, unique | Username |
| 6 fonts (3 serif, 3 sans), 4 themes, 3 appearances | Aa sheet |
| 1 pt per step | Text size |
| 5 min – 24 h; 15 min floor for low-follower feeds | Fetch interval |
| 10 s connect / 20 s total | Fetch timeouts |
| ~150 words | `content:encoded` threshold for skipping extraction |
| 2× interval / >10 s / ≥3 errors / 404–410 for 7 days | Health thresholds |
| Last 10 item titles | AI tagging input |
| 50 neighbors, 100 recs, < 3 follows = cold start | Recommendations |
| 200 items | Persisted timeline cache |
| 90 days idle, no saves | Guest deletion |
| 30 days with no followers | Stop fetching a feed |
| 50–200 testers | Phase 2 beta |
| ~70 feeds | V1 seed set / test fixtures |
| 18–20 px radii, 44 px tap targets | V1 visual system to keep |
