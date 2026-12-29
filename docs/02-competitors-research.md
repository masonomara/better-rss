# Competitors Research

Checked 2026-12-20. Goal: [01-goal.md](01-goal.md).

## Recommendation

Ship 1.0 as the calm reader that works the second you open it. The products we looked at each cover only part of that:

- **No account, but a catalog and sync.** Feeeed and Current need no account, but they keep feeds on the device. Feeeed has no sync, and Current's iCloud sync draws complaints. Inoreader, Feedly and Readwise fetch on a server, but you sign up first. Better RSS fetches on the server with no sign-up, then keeps everything when the user signs up. Lead with that.
- **Free full text and offline saves.** Inoreader puts "Full content persistence", "Offline reading" and the "Background audio player" behind Pro. Readwise has no free tier. We give extraction and offline bookmarks to everyone. Keep them free, and keep the existing rate limits as the cost control.
- **No AI in the reading surface for 1.0.** Feedly, Inoreader, Readwise and Feeeed sell AI summaries. Reeder, NetNewsWire and Current don't, and those are the polished, calm apps that match our bar. Keep AI behind the scenes: safety and topic tagging for Explore, as now.

Copy three things:

1. **Reeder's podcast and video handling, for the planned player.** Reeder plays video and podcasts in one timeline, with a podcast player that has chapter markers and a scrubber, and a setting to exclude YouTube Shorts. The player should play in the background from day one, because Inoreader charges for that.
2. **Reeder's timeline position in place of unread counts.** This confirms our "left off" model. Don't add unread badges.
3. **A small keyword and media-type filter on the timeline** (Reeder's "Filters"), after 1.0, as an extra kind of tag chip. It's the one feature the calm apps have that we lack, and it fits the existing tag chips.

Don't copy Reeder's "Shared Feeds" (public tag feeds) or Inoreader's "Output feeds". Both are a public identity, which the goal rules out.

## Comparison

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

## Evidence by product

### Reeder

Verified ([reeder.app](https://reeder.app/), [App Store](https://apps.apple.com/us/app/reeder/id6475002485)):
- Free with in-app purchases of $1.99 a month or $14.99 a year. iPhone, iPad and Mac. "Data Not Collected."
- "a unified timeline" of feeds, "videos, podcasts and social media posts".
- Syncs "your subscriptions, timeline position and tagged items" over iCloud. No third-party sync.
- "Filters": timelines by keyword, media type or feed type. "Shared Feeds": any tag becomes a public feed.
- Podcast player with chapter markers and a scrubber, better YouTube detection, an exclude-Shorts setting, a custom in-app browser (2026.12). Reddit support was removed.
- Version 2026.12, Nov 28. 4.3 stars from 942 ratings.

From third parties: the free tier is 10 feeds with no OPML import ([Feeder, checked Sept 2026](https://feeder.co/knowledge-base/rss-basics/feedly-vs-reeder/)). The old app lives on as Reeder Classic, a one-time purchase.

Does well: one calm timeline for every media type, position instead of unread counts, and a real podcast player.
We can do better: Reeder has no discovery and no recommendations, so a new user starts with an empty app. Ours starts with starter feeds and Explore. Reeder sync is iCloud only, so it can never reach Android or the web. Ours is server-side.

### NetNewsWire

Verified ([netnewswire.com](https://netnewswire.com/)): free and open source; Mac, iPhone and iPad; reader view; sync via iCloud, Feedbin, Feedly, BazQux, Inoreader, NewsBlur, The Old Reader and FreshRSS. Version 7 shipped in early 2026 with the Liquid Glass design ([AlternativeTo](https://alternativeto.net/news/2026/2/netnewswire-7-0-launches-with-liquid-glass-design-performance-enhancements-and-bug-fixes), [NetNewsWire blog](https://netnewswire.blog/2026/01/27/netnewswire-for-mac.html)).

Does well: free, fast, trusted, native. It is the price anchor: a free iOS reader with no account is normal.
We can do better: no discovery, and full text is only what the feed gives plus a reader view. NetNewsWire is a client for whatever service you bring. We are the service.

### Feeeed

Verified ([App Store](https://apps.apple.com/us/app/feeeed/id1600187490)): free, "no ads or purchases"; "100% private and on-device (no servers, no accounts, nothing leaves your device)"; a curated catalog of feeds by topic; a chatbot that recommends feeds; for new users, "tap 'generate feed', type or tap your interests"; free AI summaries; "There's no built-in podcast player". 4.8 stars from 1.3K reviews ([App Pricing Lab](https://apppricinglab.com/app/apple/1600187490)).

Feeeed is the closest to us: free, no account, discovery-first. Its high rating shows the no-account, discovery-led approach works on iOS.
Does well: onboarding by interest, so the first feed is personal.
We can do better: Feeeed has no sync and no server, so it can't share fetches, extraction or topic tagging across users, and every device polls every feed. We can move a guest to a new phone through sign-up. It has no podcast player, which our planned player would add.

### Current

Verified ([App Store](https://apps.apple.com/ca/app/current-reader/id6758530974)): $12.99 once, "No subscription. No ads. No tracking." Local RSS with no account, iCloud sync for local feeds, or sync services. "Full-text article extraction." YouTube plays inline. Release notes add a "'building your river' animation for cold starts". Several reviews say iCloud sync was unreliable, and the developer says sync was "completely rebuilt".

Does well: a polished new indie reader, and its cold-start animation is the same idea as our "Building your feed".
We can do better: sync built on iCloud and local stores is where reviews complain. Ours is server-side and already handles guest merge.

### Inoreader

Verified ([pricing](https://www.inoreader.com/pricing)): Free "forever" with 150 RSS feeds; Pro $9.99 a month or $7.50 a month yearly (a holiday offer showed $3.75), with 2,500 feeds. Pro-only: "Full content persistence", "Offline reading", "Background audio player", "Enhanced podcasts and videos", AI summaries and tags, an hourly guaranteed refresh, and the personal API key. Free includes "Load full content", 10 translations a day and 5 text-to-speech articles a day. Discovery: feed finder, top feeds, global search, trending (Pro). You create an account to start.

Does well: the widest feature set, and a free tier with full-text loading.
We can do better: everything we offer free (offline saves, background audio once the player ships, refresh within minutes) is a Pro feature there. And a user can start without an account.

### Feedly

Verified ([help article, updated Oct 2024](https://help.feedly.com/article/140-what-is-the-difference-between-feedly-basic-pro-and-teams)): Free, Pro, Pro+ and Enterprise. Pro+ adds "Feedly AI feeds" and an RSS Builder for sites without RSS. Enterprise targets threat, market and competitive intelligence. Feedly's pricing page didn't load, so prices come from third parties: Free up to 100 sources, Pro about $6.99 a month, Pro+ $12.99 a month or $99 a year ([ReadLess](https://www.readless.app/blog/feedly-pricing-2026-free-vs-pro-limits), [SocialRails](https://socialrails.com/blog/feedly-pricing)).

Feedly has moved toward businesses and AI market intelligence. It's the name people know, but not a consumer competitor for a calm reader. The one lesson: an "RSS Builder" for sites without feeds is what users want when discovery fails. We already log those domains to `requested_domains`.

### Readwise Reader

Verified ([pricing](https://readwise.io/pricing)): no free plan, a 30-day trial; full Readwise $9.99 a month billed yearly, Reader only $7.99. RSS, newsletters, YouTube, PDFs and EPUBs, text to speech, Ghostreader AI. It also offers an MCP server, a CLI and an API.

This is a read-later app that also takes RSS, not a feed reader. It covers our Library, not our timeline. Its MCP server and API show where power users are heading, but that is a paid, account-first audience.

## What this means for the build

### Technical (inferred)
- **Player.** Reeder sets the bar: chapters, a scrubber, and play that keeps going in the background. Background audio on iOS needs native work (an audio background mode and a native player module), so it isn't checked until the native build compiles. Pick the library in the player's plan, and check its current API then.
- **Shorts filter.** If video items land in the player, exclude Shorts by default. YouTube durations already come from the worker, so a duration or URL rule in `packages/core` can do it without new I/O.
- **Filters.** A keyword or media-type filter fits `get_timeline` as an extra optional argument beside the tag. Don't build it for 1.0.
- **Cost.** Giving away what Inoreader charges for only works because fetching and extraction are shared and rate-limited. Keep `pnpm cost:report` in the launch checklist.

### UX
- First-run: we and Feeeed are the only ones that show content before any setup. Keep the starter timeline. Feeeed's "type or tap your interests" is a stronger first step than suggestions at positions 3, 8 and 14, and our topic data could drive it. Candidate for after 1.0.
- No unread counts, no AI summaries, no social feeds. The calm apps (Reeder, NetNewsWire, Current) share this restraint, and the goal's bar points the same way.
- App Store copy should say plainly: no account, no feed limit, free full text, offline saves. Those are the things competitors cap or charge for.

### DX
- Reeder and Current each rebuilt sync. Our server-side model, with `merge_guest` for the one hard case, avoids that whole class of bugs. Don't add device-side fetching or iCloud.
- Each feature we copy should be one pure function in `packages/core` plus one argument to an existing RPC, not a new service.

### AX (coding agents)
- Readwise ships an MCP server and CLI for its users. That's out of scope for us, but it's the same principle as our side: things an agent can run and check. The operator scripts and PGlite tests already do this. Give the player the same: pure queue and progress logic in `packages/core`, tested with Vitest, and a thin native layer.

## Verified vs inferred

Verified from the vendor's own page or App Store listing on 2026-12-20: Reeder's price, features and sync; NetNewsWire's features and sync; Feeeed's no-account model, catalog, AI and missing podcast player; Current's price, extraction and sync; Inoreader's prices, limits and Pro features; Feedly's tier names and Pro+ features; Readwise's prices and features.

From third parties only: Reeder's 10-feed free tier; all Feedly prices and the 100-source cap (feedly.com/pricing didn't load); Feeeed's rating count; NetNewsWire release dates.

Inferred: that our differentiator is "no account, plus server fetch"; that AI summaries don't fit the calm segment; the technical, DX and AX effects above; which features to copy.

Not checked: download or revenue figures for any product. Reeder's reader-view depth. Feedly's full-text and podcast handling. Android behaviour.

## Scratch: competing hypotheses

- **H1. "Free, no account, server-backed" is the wedge.** Confidence: medium-high. Only Feeeed and Current skip the account, and neither has a shared server. Changes it: a review or App Store data showing users don't value starting without an account, or Feeeed adding sync.
- **H2. The podcast and video player is the next most valuable feature after 1.0.** Confidence: medium. Reeder put it in the core of its rewrite, Feeeed users lack one, and Inoreader charges for background audio. Changes it: PostHog showing few podcast or video items opened, or users asking for filters more than playback.
- **H3. Interest-based onboarding beats inline suggestions.** Confidence: medium-low. Feeeed does it and is rated 4.8, but that's one app and we have no funnel data. Changes it: PostHog follow rate in the first session for guests under 3 follows.
- **H4. Skip AI summaries.** Confidence: medium. Calm, well-reviewed apps skip them, and the people who pay for them (Feedly, Inoreader, Readwise) are on account-first, paid plans. Changes it: AI summaries becoming expected in free iOS readers, as Feeeed hints, or reviews asking for them.
- **H5. Keyword and media filters are worth adding.** Confidence: low-medium. Only Reeder makes them central. Changes it: users asking for mute words, or heavy tag-chip use, which would show they want to slice the timeline.
- **H6. Charge later the way Reeder does (cheap subscription).** Confidence: low. Out of scope for 1.0 by the goal. Changes it: `pnpm cost:report` showing per-user cost growing faster than expected.
