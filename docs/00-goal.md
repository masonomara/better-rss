# Better RSS Research

## Project context

Better RSS is a simple, clean RSS reader. It's mobile first, in portrait and landscape: iOS first, then Android, then the web, built with React Native and backed by Supabase. Every feed anyone adds goes into one shared public catalog that every user can browse, search and follow. People who don't know what an RSS feed is still get a full reading experience by following feeds others have already added.

The main priority is and always will be to be as perfect as Apple Notes: simple purpose, simple architecture, simple design, simple implementation. Cut taglines, helper text and secondary labels. If a screen needs them to make sense, fix the layout. Every decision should elevate the user experience (UX), developer experience (DX) and agent experience (AX) at once, without breaking anything.

Users sign up, follow feeds and read one merged, newest-first timeline of everything they follow: articles, YouTube videos, podcasts, whatever. They bookmark articles to read later and favorite the ones they love. Explore offers categories, random feeds, recommended feeds and popular feeds. Categories come from how people name their folders and tags, or from feed metadata, never from a hardcoded list. Search matches feed names, metadata and those crowd categories, and turns a pasted URL into a new feed. Tags and folders help people organize, but the app never pushes them and works fine without them. Most content reads inside the app, but when the content or link says to leave, the app lets you. Nobody is locked in.

There's no algorithm beyond one simple idea: you subscribe to this feed and this feed and this feed, and that gives you a similarity score with users who subscribe to the same ones. The top 100 feeds those users follow become your recommendations, rotated and weighted toward higher similarity. Ignore a suggestion and it never shows again.

Setting up an account is as easy as can be: email, Google or Apple. Then a user sets a username and a nickname (think Twitter handle and display name) and picks from a few intentional customizations, modelled on Apple Books: six themes with light and dark looks, a choice of fonts, and spacing and margins. Nothing crazy. More user features are welcome as long as they take nothing away from the simplicity.

## Users

**Readers** make an account, follow feeds and read them in chronological order. They follow and unfollow any feed, bookmark and favorite articles, share links, reset a forgotten password and delete their own account. The profile picture comes from Google or Apple, or defaults to initials. It's a little charm; this is not social media. Sharing means the standard iOS share sheet: text, email, copy link. No reposts, and no feeds of their own.

**Content creators** have no account type or in-app powers in this version. Better RSS should be flexible enough to adapt to whatever they publish: RSS, Atom or anything similar. The website tells them how to make sure their site works with Better RSS.

**Admin:** me. I have access to Supabase and I'm good to roll. The pipeline rewrites feed fields on every fetch, so admin edits go into override columns that win over fetched values.

## The app

### Navigation

- Bottom tabs: Feed · Explore · Library, as custom tabs in Spotify's style.  
- Top bar: the avatar on the left (opens Profile), the screen title, and one screen-specific control on the right. On Feed that control is the Aa sheet; on Library it's sort.  
- Gestures: long-press any card for the native context menu (Share, View feed, Copy link). Swipe back from anywhere in the reader, as Current does.

### First launch and accounts

- The app opens straight into a guest Feed of the most popular feeds. No onboarding carousel, no sign-up wall. A later version might start from a curated feed.  
- Guests can do everything: scroll, read, bookmark, favorite and follow. The first screenful mixes in a few inline Follow cards from popular topics, as feeeed does. After the first follow, the timeline quietly reshapes around it.  
- The cold start shows real cards from cache in under a second. With an empty cache, show a short "building your feed" state, as Current does, rather than a blank screen.  
- A guest's Profile shows one line, Sign up to keep your feeds, with Sign up and Log in.  
- Sign up offers email and password (show/hide), Google or Apple. One more screen sets the username (unique, lowercase, 3–20 characters) and nickname (free text). Everything the guest did carries over, and the user lands back on their Feed, business as usual. Errors show as an alert. Offer 2FA later in Settings.  
- Log in: email, password, Google, Apple, a "Forgot your password?" link, a Log in button with a spinner, and a link to sign up. Errors show under the inputs and as a notification at the top of the screen.  
- Forgot password: enter your email, tap Send, see a "Check your email" screen.

### Feed

- One timeline of everything the user follows, newest first. Pull to refresh syncs from the server and asks the worker to prioritize your feeds; it doesn't refetch the web.  
- Tag chips appear above the timeline only when the user has tags, and Settings can turn them off. Tapping one shows just that tag's feeds, like a quick category.  
- The article card: publication name and relative age ("Just now", "5m", "3h", "2d", "1y") on one line, then the title, two lines of description, and the image.  
- Two visible buttons: bookmark and favorite. Tapping the publication name opens the feed page, which replaces a "View feed" button. Share moves to the context menu and the reader toolbar. That cuts the card from four buttons to two without losing a function.  
- The joyful save: the icon fills at once with a 150 ms scale-and-fill and a light haptic. Tapping again removes it. Bookmarks and favorites use different icons, never just different colors.  
- Media cards by feed kind, Folo-style: video shows a 16:9 thumbnail with duration; podcast shows title and play time; social shows the text first, with no title row.

### Reader and the Aa sheet

Tapping an article opens the in-app reader. One control opens the original in the in-app browser. Media items (YouTube, podcasts) open to a player card instead of extracted text.

The Aa sheet copies Apple Books' Themes & Settings panel (decided in `08-phase-3-review.md`, item 8):

- Size: A / A, one point per step  
- Appearance: Light · Dark · Auto  
- Themes: Original, Quiet, Paper, Bold, Calm, Focus, each with a light and a dark look and its own font (Bold turns on bold text)  
- Customize Theme: font (Athelas, Charter, Georgia, Iowan, Palatino, San Francisco, Seravek, Times New Roman, previewed in place) and Bold Text  
- Accessibility & Layout Options: sliders for line, character and word spacing and margins, plus Justify Text  
- Reset Theme

The sheet sets the timeline's text size too, as Current's font size setting does.

### Explore and search

- Explore and search share one tab. The default view is App Store-style rows, each with See all: Categories, Similar (Popular for guests), Random, Popular. No section subtitles. See all opens the full index.  
- A feed card shows the image or a letter-colored placeholder, the title, a short description and Follow. Follow flips to Following immediately.  
- A category page lists its feeds, sorted by similarity, then popularity.  
- Typing turns Explore into live results: feeds first, then topics. Feeds match on title, URL, description or anything in their metadata.  
- Pasting a URL runs discovery. A skeleton card holds the spot until one preview card shows the image, title, description and Follow. Any feed discovery finds joins the shared catalog, because we're trying to collect every RSS feed in the world.  
- When there's no feed, one plain, specific line says so: example.com doesn't publish a feed. The domain counts toward the "most requested" list. Open RSS, a nonprofit that builds feeds for sites without one, could be a fallback later if its terms allow.  
- Every list of results ends with one help row: What is RSS? → betterrss.app.

### Feed page

Opened from Explore, search or a card's publication name. It shows the header (image, title, description, Follow/Following), all the feed's articles, and "Readers of X also follow…".

Show health only when it affects the reader:

- Failing: Not updating since Tuesday  
- Gone: This feed has stopped · Unfollow

The admin view shows the full list.

### Library

- Three segments: Feeds · Bookmarks · Favorites.  
- Feeds lists follows A–Z, with tags and folders as optional groups, editable with a swipe. A warning dot marks a feed whose health isn't ok.  
- Bookmarks are read later. They download for offline reading.  
- Favorites mean "I loved this". They feed future recommendations and give the reader a personal anthology.  
- Bookmarks and Favorites list newest first, with pull to refresh.

### Explaining RSS

V1's most common question was "Why isn't this feed available?" The answer lives where the question comes up: in the no-feed line and the What is RSS? page. The website explains RSS to readers and to publishers ("how to make sure your blog works"), with a feed checker that runs the same discovery code as the app.

## Technical design

### Architecture

- Fetch and parse on a server. One worker fetches each feed once per interval for every follower. The phone never parses XML. This fixes slow launches, web CORS, feed health, sync and read state in one move, and V1 already taught it: parsing and caching belong on the backend.  
- A shared catalog and a private library. The catalog (feeds, items, ranking, categories) is public: anyone can read it, guests included, and only the worker and the admin write to it. The library (follows, folders, bookmarks, favorites, ignores, position, preferences) is private per user under row-level security.  
- The client reads items the server already parsed. It writes only small user facts: follow, unfollow, bookmark, favorite, ignore, position, preferences.  
- Only the catalog needs moderation, and only for what Explore promotes: a feed appears in Explore once it passes an AI content check and has a few followers. Anyone can still add and read any feed by URL.  
- Normalize data from the start. A write that spans two tables is one RPC.

### Sources

Read as many feed types as possible: RSS, Atom and JSON Feed, plus YouTube, podcasts, Reddit, newsletters and social.

### Discover

When a user pastes anything into search:

- Normalize the input: add https\://, lowercase the host, strip tracking parameters and trailing slashes.  
- Check the catalog for the normalized URL, the site URL or a known alias.  
- Fetch the page. If it's a feed, done. If it's HTML, read \<link rel="alternate"\> for RSS, Atom and JSON Feed, then try /feed, /rss, /atom.xml, /index.xml.  
- Apply platform rules, since many sites hide their feeds:  
  - YouTube: youtube.com/feeds/videos.xml?channel\_id=…, which takes the channel ID, not the @handle, so resolve it.  
  - Reddit: append .rss.  
  - Substack: /feed.  
  - Mastodon: @user.rss.  
  - Bluesky: /profile/handle/rss.  
  - GitHub: releases.atom.  
- Discovery runs on the server, which avoids CORS and keeps one implementation for every client.

### Schedule

- Conditional GET with If-None-Match and If-Modified-Since. Store a content hash too, because some servers change the ETag without changing content (SparkleMuffin's notes).  
- Adaptive interval. Miniflux's entry\_frequency scheduler sets each feed's interval to its average update gap over the last week, bounded by 5 minutes and 24 hours. Start there, raise the floor to 15 minutes for feeds with few followers, and honor ttl and Cache-Control.  
- Jitter each interval so fetches don't stampede. Windows' RSS platform "salts" intervals for exactly this.  
- Per-host politeness: a concurrency cap per host, and a pause on 429 for the rest of the cycle, as Current does.  
- Timeouts: 10 s to connect, 20 s total. A slow feed delays only itself.  
- WebSub, later: when a feed advertises a hub, subscribe and receive pushes. Blogger, WordPress.com, Mastodon and Medium publish through hubs; Feedly and NewsBlur subscribe.

### Clean up

- Titles. "newyorktimes.com \| New York Times \| RSS Feeds \| Most Popular" becomes "New York Times": split the feed title on \|, –, — and :; drop segments that repeat the domain or say "RSS", "Feed" or "Most Popular"; keep the shortest segment that names the publication. Item headlines stay untouched.  
- Character codes. Decode entities with a real decoder, then sanitize HTML with an allow-list. No hacks.  
- Images. Prefer media:content or media:thumbnail, then enclosure, then the first \<img\>, then the feed's og:image, then the letter placeholder.  
- Dates that won't parse. Never drop the item:

published\_at  \= parsed date ?? updated date ?? null

first\_seen\_at \= now()

sort\_at       \= least(coalesce(published\_at, first\_seen\_at), first\_seen\_at)

Taking the earlier of the two stops future-dated items from pinning the top, and keeps backdated items from popping up deep in the timeline, a problem Current's changelog describes.

- Duplicates. Item key \= GUID, else canonical link, else a hash of title \+ date \+ summary.

### Health

- ok: fetched within twice its interval  
- slow: consistently over 10 s  
- failing: 3 or more consecutive errors  
- gone: 404 or 410 for 7 days

A 301 rewrites feeds.url automatically. The app shows a status only when it isn't ok (see Feed page).

### Reader view

- Pick the source. If the feed's own content:encoded runs over about 150 words, use it. Otherwise extract with Defuddle on the server when the item is first opened or saved, store extracted\_html and a score, and fall back to the feed content when the score is poor. Current does exactly this and allows per-site overrides.  
- Render in a WebView loaded with a local HTML template and the app's CSS variables (font, size, theme, spacing). A WebView handles tables, code, footnotes and embeds better than native HTML renderers, and it makes the Aa sheet trivial.  
- Copyright care: extracted text is fetched on demand for the reader who opened it, cached for a limited time, and always links to the source. I'm not a lawyer; check this before launch.

### Categories and search

Search runs on Postgres: full text plus pg\_trgm over feed title, URL, description and topic names, ranked by match, then follower count. Topic search ("search by topic instead of headline") adds embedding similarity once vectors exist.

Categories come from crowd naming, following Feedly's method:

1. Build a matrix with one row per normalized folder or tag name and one column per feed, where each cell counts how many users put that feed under that name.  
2. Drop "trash" names such as "My favorites". Feedly flags them by a low ratio of peak height to footprint (the number of non-zero cells), since real topics have clear peaks.  
3. Merge synonyms such as "tech" and "technology" when their normalized rows are close by Jensen-Shannon divergence.  
4. Build the hierarchy: a topic is a child of another when it connects to a subset of the parent's feeds.  
5. Rank feeds within a topic by relevance (the share of that feed's placements that fall in this topic), follower count and engagement.

Feedly ended up with over 2,500 English topics, drawn from years of user data. Better RSS won't have that data at launch, so AI fills the cold start. For each new feed, embed the title, description and last ten item titles, then ask a small model to pick from the existing topic list or propose a new one. Store each assignment in feed\_topics with source \= 'ai' and a weight. As crowd data grows, crowd weights take over.

V1's lesson was to have reporting ready for any automation. Here that means:

- every assignment has a source, weight and timestamp;  
- the admin view lists new topics, merges and low-confidence tags, and the admin can pin or reject any tag. That override always wins.

### Recommendations

Score you against other users by subscriptions, then recommend the top 100 feeds from your most similar users, rotated by similarity. Ignore removes a feed forever.

Similarity is cosine similarity over subscription sets, with each shared feed weighted by inverse popularity. Without that weight, everyone who follows one big news site looks like everyone else.

w(f)     \= 1 / log(2 \+ follower\_count(f))

sim(u,v) \= Σ\_{f ∈ S\_u ∩ S\_v} w(f)  /  sqrt( Σ\_{f ∈ S\_u} w(f) · Σ\_{f ∈ S\_v} w(f) )

This is the standard set-cosine form used in item-based collaborative filtering (w\_ij \= \|N(i)∩N(j)\| / √(\|N(i)\|\|N(j)\|)), with weights added.

Candidates and scores:

- For each user, find neighbors who share at least one feed. An index on subscriptions(feed\_id) makes this cheap.  
- Keep the top 50 neighbors by sim.  
- Score each feed the user doesn't follow or ignore: score(f) \= Σ\_{v follows f} sim(u,v).  
- Keep the top 100 in recommendations.

This runs nightly in SQL with pg\_cron. Postgres handles it comfortably for tens of thousands of users; move it to a batch job only when it outgrows the cron window.

Rotation that never makes anyone dizzy: each day, draw the visible set by weighted sampling without replacement (key \= random()^(1/score), seeded by user id \+ date). The order holds all day, changes overnight, and high scores show up more often.

Cold start: with under 3 follows, show popular feeds from the topics of the feeds you do follow. Guests see popular feeds overall.

Similar feeds on a feed page use item-item similarity over the same subscription data (feed\_similar). It's cheaper, stable and easy to explain: "Readers of X also follow…"

Keep the timeline out of this. Recommendations appear in Explore, in category sorting, and as an occasional inline Follow card in an empty or early timeline, as feeeed does.

### Read state and "new since last time"

The field has moved away from per-item unread state. Reeder replaced unread counts with a synced timeline position. Current says "nothing is owed". NetNewsWire's author regrets inventing the unread count. So:

- Store one reading\_state row per user and timeline (main feed, each tag, each feed page): the sort\_at of the top item seen.  
- On open, restore that position and draw a thin divider above it. "New since last time" is its only label.  
- No per-item unread rows. That means no badge, no "mark all as read", and no table that grows with every article.  
- If users ask to hide what they've seen, add an age filter later, as Reeder did.

### Guest accounts and auth

Guests are real users. A guest is an anonymous Supabase user with an actual user id. Anonymous users get the authenticated role and carry is\_anonymous in their JWT, so follows, bookmarks and preferences work under the same row-level security as real accounts. Policies that need a real account check is\_anonymous. Signing up links an identity to that same id, so nothing has to move.

Two cases still need code:

1. The guest logs into an existing account. One RPC, merge\_guest(guest\_id), moves subscriptions, saves and folders into the account, skipping duplicates, then deletes the guest.  
2. Native Google or Apple linking. Developers report friction linking a native sign-in to an anonymous user. Run a one-day spike before committing to the flow. Phase 0 found that supabase-js 2.119 supports `linkIdentity` with a native ID token (it sends the guest's own session), so linking is possible client-side. The device test confirmed it: sign-up links the guest's id, and `merge_guest` runs only when the identity already belongs to another account (`docs/spikes/C-guest-linking.md`).

App Store rules that shape the flow:

- Sign in with Apple. Guideline 4.8 requires apps with a third-party login to also offer an equivalent option that limits data collection to name and email; Sign in with Apple meets it. With Google in the app, ship Apple too.  
- Account deletion. It must start inside the app and be easy to find, and apps using Sign in with Apple should revoke the user's tokens. Deletion is an Edge Function using the service key server-side: revoke Apple tokens, delete the user (cascading through library tables), recount followers.

Housekeeping: anonymous sign-ins are rate-limited per IP. A weekly job deletes guests idle for 90 days with no saves.

### Offline and the Notes feel

"Open instantly, never lose data, one obvious thing to do." The Notes feel comes from opening on the last screen instantly and refreshing behind it.

- Instant open. The persisted query cache holds the last 200 timeline items, the library and preferences. The app renders from it before any network call, then refetches.  
- Never lose data. Every write is optimistic, queued while offline, and retried. TanStack's per-query persister doesn't persist setQueryData on its own, so persist mutations or write through to the persister.  
- Offline bookmarks. Saving an item downloads its reader HTML and lead image to the device.  
- When to upgrade. If offline use of the whole timeline matters, switch the read model to PowerSync's synced SQLite. The query layer sits behind one useTimeline() hook, so screens don't change.

## Analytics

| Question | Events |
| :---- | :---- |
| Why isn't my feed available? | add\_feed\_attempt {input\_kind, result: found\|discovered\|no\_feed\|error}, plus the most-requested domains with no feed |
| Does discovery work? | follow {source: explore\_popular\|random\|similar\|category\|search\|inline\|url} |
| Is the reader good enough? | article\_open {mode: reader\|browser, extract\_score}, reader\_to\_browser |
| Do recommendations help? | rec\_impression, rec\_follow, rec\_ignore |
| Do guests convert? | guest\_start, signup {method}, guest age at sign-up |
| Retention | weekly active readers, follows per user, saves per user |

Keep article titles and URLs out of analytics, so it never becomes a reading history. Leave session replay off; it doesn't suit a calm reading app.

## Guardrails

- One module per concept: one fetchAndParse(), one subscribe(), one bookmark service. Screens only render.  
- Schema as code: declarative SQL migrations, row-level security policies and seed data in the repo; types generated from the schema; TypeScript throughout.  
- A pure, tested core package. Parsing, merging, ranking, HTML cleaning, relative dates and image choice are pure functions with fixture tests.  
- Tokens for color, type, spacing and radii live in one file, read through StyleSheet or a token system.  
- Secrets stay on the server. Only the anon key reaches the client; commit .env.example, ignore .env.  
- Docs for people and agents: a README (what, why, setup in three commands) and an AGENTS.md (architecture map, invariants, how to verify a change). Small files, typed routes, IDs in URL params. Use the Supabase MCP servers in development.  
- The timeline stays chronological, with no engagement-based interaction. Similarity scoring lives only in Explore, category sorting and a feed page's similar feeds.  
- Restraint: no unread counts. So annoying.

## Tech stack

| Layer | Choice | Fallback |
| :---- | :---- | :---- |
| App framework | Bare React Native CLI |  |
| Server state | TanStack Query with a persisted cache (MMKV) |  |
| UI state | Zustand (theme, font, chips on/off) |  |
| Backend | Supabase: Postgres, Auth, Cron, Edge Functions, pgvector |  |
| Feed worker | Edge Function that claims due feeds with a lease on `feeds.next_fetch_at`, triggered every minute by pg\_cron. Measured on the Free plan: 40 feeds per invocation at concurrency 8 in 8 s, largest parse 203 ms (`docs/spikes/A-worker-runtime.md`) | Always-on Node container; Supabase Compute; Cloudflare |
| Parser | feedsmith | react-native-rss-parser (V1), rss-parser, node-feedparser |
| Article extraction | Defuddle in an Edge Function, one page per request (p95 765 ms; a batch of 40 hit the resource limit) (`docs/spikes/B-defuddle.md`) |  |
| Analytics | PostHog |  |
| AI | Embeddings and a small LLM for tagging, called from the worker | Cloudflare |

The calm readers win praise. feeeed, Current, Reeder and NetNewsWire all describe themselves by what they leave out. That matches the goal's thesis and gives a clear position: the calm reader with discovery. None of them pairs both.

Discovery is weak in the calm apps and noisy in the smart ones. Feedly and Folo have discovery buried in business or AI framing. NetNewsWire, Current and Unread have almost none. Better RSS can own the space between.

On-device is a selling point for feeeed and many small apps, but it rules out a shared catalog, cross-device sync and server-side extraction. Better RSS should say plainly what it stores: follows and saves, never reading history beyond position.

## Risks

| Risk | Answer |
| :---- | :---- |
| Spam or adult feeds surfacing in Explore | Explore promotes a feed only after an AI content check and a few followers; the admin can demote; reading by URL stays open |
| Publishers blocking or tarpitting the worker | An honest user agent with a contact URL; conditional GET; per-host caps; 429 back-off |
| Worker cost as the catalog grows | Adaptive intervals; skip feeds with no followers in 30 days; WebSub where offered |
| Extraction quality and copyright | Score, fall back to feed content, always link out; legal review before launch |
| Recommendations too generic | Inverse-popularity weighting; measure rec\_follow against rec\_ignore |
| AI tag drift | Source and weight on every tag; a weekly report; admin overrides win |
| Anonymous-user bloat | Idle-guest cleanup; IP rate limit |
| App Store rejection | Sign in with Apple beside Google; in-app deletion with token revocation |

## What we’re stealing from competitors

| App | Model | What they do well | What we take | What we do better |
| :---- | :---- | :---- | :---- | :---- |
| Feedly | Cloud, freemium, AI for business | Topic discovery built from users' folder names; paste a site URL and it finds the feeds; Reddit and newsletter ingestion | The taxonomy method, autodiscovery, similar sources | Feedly drifted into market and threat intelligence. Stay a calm consumer reader. |
| Inoreader | Cloud, freemium | Search, archiving, rules | Full-text search over items | Fewer knobs |
| NetNewsWire | Free, open source, native | Speed, stability, no tracking, no account | Restraint: Brent Simmons calls unread counts a "tyranny" and says an app should have boundaries | Discovery, which NetNewsWire leaves out |
| Reeder | iCloud sync, subscription | One timeline for RSS, YouTube, podcasts and social; no unread counts; synced timeline position | Saved position instead of unread state | Reviewers still ask for a light "mark as read"; offer "new since last time" |
| Current | One-time \$9.99, indie | "Nothing is owed"; no badges; scored extraction that falls back to feed content; pauses a host that returns 429; a "building your river" animation on cold start | Extraction scoring, host back-off, a calm cold start | One review says managing feeds takes several drill-downs. Keep feed management flat. |
| feeeed | Free, fully on-device | No account, no servers; mixes YouTube, Reddit and newsletters; in-feed follow suggestions that MacStories found accurate | Inline follow suggestions, mixed media | Cross-device sync and a shared catalog, which on-device can't give |
| Readwise Reader | \$12.99/month power tool | Splits Library from Feed; Feed has Unseen and Seen; items move to Library | "Save to Library" as the bookmark model | Simplicity. Reader is for power users; Better RSS is for people who don't know RSS. |

## Takeaways

The calm readers win praise. feeeed, Current, Reeder and NetNewsWire all describe themselves by what they leave out. That matches our thesis and gives a clear position: the calm reader with discovery. None of them pairs the two.

Discovery is weak in the calm apps and noisy in the smart ones. Feedly and Folo bury it in business or AI framing; NetNewsWire, Current and Unread have almost none. Better RSS can own the space between.

On-device is a selling point for feeeed and many small apps, but it rules out a shared catalog, cross-device sync and server-side extraction. Better RSS should say plainly what it stores: follows and saves, and no reading history beyond position.

---

# V1 (Cureader)

### Summary

Cureader is an RSS reader built with Expo (React Native) and Supabase. It shipped on the App Store as "Cureader: A Conscious RSS Reader" (app id 6474350427): chronological, ad-free, no algorithm. Its central idea is a shared public catalog. Any feed one person adds, everyone can find, browse by category and see ranked by popularity, so a new user never needs to know what a feed URL is.

The listing promises a "mindful browsing experience" for long-form content: no AI recommendations, no "For you" page, no targeted ads. Release 2.2.0 highlights "Improved Password Recovery Process"; app.json is at 2.2.1.

Two decisions produced most of the complexity: the shared catalog (creators, admins, categories, follower arrays, the admin key) and fetching feeds on the device (slow launches, no cache, broken web). The reading experience, the part that would make it feel like Apple Notes, never got built.

### Why I made it

I made Cureader because I wanted to work in React Native and, more importantly, I wanted an RSS reader to help me read more. I had trouble discovering enough good sources. Most of my content was weighted by engagement or catered to what I (or others) impulsively engage with online, not the mindful content I want filling my timeline. I don't think a dopamine-hitting, engagement-based model is the best way to spend my time scrolling. RSS feeds, published independently of any app and not tied to app usage or monetization, seemed in theory the fairest way to start that kind of platform.

I wanted Cureader free, beginner friendly and easy for everyone, since most hardcore tech enthusiasts will build their own RSS reader anyway. Supabase kept costs low enough for that, and any monetization will put sustainability over profit. I interviewed users often, going over their tasks in the app, and shipped updates from what I learned.

A mindful app needs its content and engagement untied from the app. The app should stay fair and just with what users read, not skew toward their impulses.

### What worked

- RSS. My assumption that RSS is a fair, mindful way to deliver content held up. I enjoyed using the app, I never felt I missed information, and what came across my screen felt unbiased and interesting. When everything works it's great, though it comes with its own issues. It's also safer than building a two-sided market of people making content only for the app.  
- Supabase. The auth was simple, the database cost was low, and I already knew its Postgres structure.  
- React Native RSS Parser by James Lawler, a huge shortcut.  
- React Native. I got into mobile with Swift and only had Apple devices, so I tested a little on Android but pressed to market without it. I'm a lot better with React Native now, and its support is growing faster than Kotlin and Xcode.  
- The interaction design. It was simple, and nobody had trouble with it. No glaring issues, though there's room to improve. I chose accessibility and clarity over flashy colors and fonts and stayed close to native iOS patterns, so the app matched people's expectations and felt calm. My understanding of React Native limited how much I experimented with interaction patterns, and I'd like to explore those more.  
- Parsing on the device was surprisingly lightweight. Memory load was never an issue.

### What went wrong

- Expo. I began with Expo and immediately ran into issues with Redux state, customizations, packages and dependencies. I stuck with it so I could publish, but stopped making decisions around it. Realizing I'd have trouble combining React Redux with Expo was discouraging and told me a huge overhaul was necessary. I'd rather restart without Expo than improve it as is.  
- State management. The hardest part was setting state for subscriptions and follows: waiting for the database to accept something and passing that back and forth with the frontend, and updating feed info and suggestions. I should have looked into React Query or Redux to prepare for the state changes, but I didn't see the problem coming and was more eager to make hacky fixes that worked than to untangle and rebuild the app context.  
- The backend. Storing feed data on the device was lightweight and fast, but parts would have been quicker and far more scalable with a real backend. The obvious need to rebuild it someday discouraged me from continuing. I'd offload parsing and story caching.  
- Feed quality. RSS sources were far less uniform than I expected, and many feeds were badly set up or deprecated. The New York Times Most Popular feed was titled something like "newyorktimes.com \| New York Times \| RSS Feeds \| Most Popular", which is hard to scan in a list of feeds to subscribe to. Character codes needed hardcoded hacks. I added a way for users to suggest new titles and photos, and something like that is necessary. If I hired help, I'd have someone find ugly images and titles and fix them to a consistent syntax, while letting each feed keep any creative headlines it wants.  
- Discovery. Finding relevant feeds was an immediate issue at launch. I added about 70 myself, and people just subscribed to the most popular ones. There was no trending feature and little sorting by topic, so new users struggled to find relevant topics. I started tagging every new feed by hand so users could sort by tag. I thought manual tagging and data upkeep would be a lot less work. It got arduous fast, waaay too much upkeep, and AI could do it. If there's any automation going on, I'd have reporting ready to go.  
- Explaining RSS. Users' unfamiliarity with RSS was the biggest obstacle. I'm still not sure RSS needed explaining, but I leaned toward yes, since I was asking people to subscribe to feeds. ("Why is this feed not available?" "Well, they don't have an RSS feed.")  
- Rushing to market. I don't regret it, but it left me making future updates that weren't backwards-compatible. I wish I'd added more advanced analytics. I tracked total signups, users who subscribed to a feed and users who saved an article.  
- Feedback. I got little from people who weren't interested in RSS: those who just wished they could enter their own feeds, and the age-old "Where did you find all your feeds?" The biggest issue was searchability and discovery for newer users, which I expected.

### Where AI helps

AI would make search, discovery, recommended feeds and suggested feeds much better. Issue number one was organizing incoming data consistently. AI can fill in blanks, adjust existing content, tag feeds and articles by topic, and eventually match users for recommendations. It could make search super fun too: searching by topic rather than headline.

I grouped and recommended feeds rather than stories to avoid engagement bait, but I'm open to anything there and want it to stay open-ended. It would be nice to tease recommendations into the app while weighing how to avoid engagement-based interaction. New content and discover sections could be AI-driven, but existing timelines should stay closer to chronological than "popular".

Future versions should improve the quality of RSS feeds, scale up how the app explains RSS, and make feeds more relevant and discoverable.

### What to keep

- The thesis: chronological, no algorithm, ad-free, approachable. "Conscious" reading is a clear position.  
- Cold-start discovery. New users see Popular Feeds and categories, and every empty state points to Explore.  
- One box for search and add. Autodiscovery would finish the idea.  
- Feed health statuses.  
- The visual system: one strong accent, neutral greys with paired light and dark tokens (textHigh/Medium/Low, surfaceOne, border), serif with slight negative tracking, 18–20px radii, 44px tap targets, and placeholders that make imageless feeds look intentional. Make it customizable the way Apple Books is: serif or sans, colors, font size and letter spacing.

---

# Build Order

## Phase 0: Foundations (no users)

- Repo and guardrails. Schema as code, row-level security, generated types, a tokens file, README and AGENTS.md, and CI running the core tests. Cheap now, expensive to add later.  
- Core package. Parsing, cleanup, dedupe, sort\_at, relative dates and image choice, all as pure functions. Build the test fixtures from V1’s \~70 feeds, including the ugly ones: the NYT title, bad dates, character codes.  
- Test: worker runtime. Can an Edge Function fetch and parse a batch of feeds within Supabase’s CPU and time limits? If not, move to the Node container now. Don’t find out in Phase 3\.  
- Test: guest to Apple/Google linking. This is the one-day test the doc already calls for. The result decides whether sign-up links the guest’s id or runs merge\_guest.  
- Test: Defuddle on whichever server runtime wins.

Exit test: one command turns any URL into clean, deduplicated items in Postgres.

## Phase 1: Internal alpha, “It reads” (TestFlight: you and a few friends)

- Feed worker. Discovery, scheduling (conditional GET, adaptive intervals, jitter, per-host caps, timeouts) and health states. Start with the YouTube, Reddit and Substack rules; the others can wait.  
- Seed catalog. A hand-picked starter OPML plus a broad stand-in list (V1's own feeds were lost with its Supabase project), so the guest Feed is never empty. Add the admin override columns now.  
- Guest session. An anonymous Supabase user on first launch. No accounts yet.  
- Follow by URL. The search box only accepts URLs for now: paste one, see a preview card, tap Follow.  
- Timeline. Chronological, drawn from the local cache first, with pull to refresh. The card has two buttons, bookmark and favorite.  
- Basic reader. A WebView showing the feed’s own article text (content:encoded); otherwise open the in-app browser. Server-side extraction comes later.  
- Bookmarks and favorites. Saves show instantly, queue while offline, and appear in a plain Library list.  
- Analytics. PostHog with add\_feed\_attempt, follow and article\_open from day one. Missing analytics was a V1 regret.

Exit test: you use it daily instead of Cureader for two weeks, and the worker runs for a week without babysitting.

## Phase 2: Closed beta, “It finds” (TestFlight: 50–200 readers, invite V1 users)

- Explore: Popular and Random rows, each with See all. These need only follower counts.  
- AI categories. Tag each feed with embeddings plus a small model, stored with source and weight in feed\_topics. Saved SQL queries in Supabase are enough for the admin view. Build the reporting before you trust the automation.  
- Explore moderation gate. A feed appears in Explore only after an AI content check and a minimum number of followers.  
- Search. Postgres full-text search plus trigram matching, showing feeds, then topics. Add the help row, and log the no-feed line so you build the most-requested domains list.  
- Feed page. Header, articles, Follow.  
- Accounts. Email, Google and Apple, then the username and nickname screen. The guest’s data carries over. Log in, forgot password, log out.  
- Delete account, with Apple token revocation. The App Store requires it, so build it now and avoid surprises in review.  
- Folders and tags, optional, in Library. Ship them early: crowd categories need this data, and the sooner it builds up, the sooner the AI tags can step aside.  
- Website v0. What is RSS, Privacy, Terms, Contact. The App Store needs the privacy policy URL.

Exit test: guests sign up, most pasted URLs resolve to a feed, and new users find something to follow without help. That last one is the problem V1 never solved.

## Phase 3: Public launch, iOS 1.0

- Reader extraction. Defuddle with a quality score, fallback to the feed’s own text, and per-site overrides. Get a legal review before launch.  
- Aa sheet. Apple Books' Themes & Settings: size, 6 themes with light and dark looks, 8 fonts, bold text, spacing, margins, justification and appearance. It also sets the cards' type.  
- New since last time. A saved reading position plus a divider line. No unread counts.  
- Feed health UI. Failing and Gone on the feed page, a warning dot in Library.  
- Tag chips above the timeline.  
- Offline bookmarks. Download the reader text and lead image.  
- YouTube cards. A 16:9 thumbnail with duration. Podcasts come later.  
- Polish. The save animation with a haptic, context menus, swipe back, the “building your feed” state, and inline Follow cards from popular topics.  
- OPML import and export. Cheap, and it lets RSS veterans move in on day one.  
- App Store check. Sign in with Apple beside Google, in-app deletion, privacy labels.

Exit test: the legal review is done, crashes are rare, and you know what the worker costs per 1,000 feeds.

## Phase 4: 1.1, “It knows you”

Start once enough users follow 3 or more feeds. Before that, similarity scores are mostly noise.

- Similarity recommendations. A nightly job, weighted similarity, the top 100 feeds per user, a gentle daily rotation, and Ignore that hides a feed forever. This adds the Similar row and similarity sorting on category pages.  
- “Readers of X also follow” on feed pages.  
- Recommendation Follow cards in new users’ early timelines.  
- Favorites as a recommendation signal.  
- Watch how often people follow a recommendation versus ignore it.

## Phase 5: 1.2, “Crowd-sourced”

- Crowd categories. Feedly’s method, run on folder and tag data once there’s enough. Crowd weights take over from the AI tags.  
- Topic search with embeddings.  
- WebSub. Feeds push updates, cutting worker cost and delay.  
- Podcast player cards and social cards.  
- The remaining platform rules: Mastodon, Bluesky, GitHub.

## Phase 6: Reach

- Android. Same React Native codebase, real test devices, and Google Play’s login and deletion rules.  
- Web. Server-side discovery has already solved the browser’s cross-site (CORS) blocks.  
- Creator docs and feed checker on the website. Pull this earlier if “no feed” is the most common failure in analytics.  
- Later, if needed: 2FA, the Open RSS fallback (check its terms first), and PowerSync if people want the whole timeline offline.
