# Fixture triage

Snapshot of `packages/core/fixtures/feeds.txt` taken 2026-11-20 from this machine: 79 of 102 stored.

## Dead or retired (HTTP 404)

- https://jsonfeed.org/feed.json
- https://rss.nytimes.com/services/xml/rss/nyt/MostPopular.xml
- https://feeds.megaphone.fm/ADL9840290619

## Blocked from this machine

- https://www.reddit.com/r/technology/.rss (http 404). Test again from the worker host in spike A.
- https://www.reddit.com/r/programming/.rss (http 429). Test again from the worker host in spike A.

## Over the 10 MB response cap (`too_large`)

Useful as stress inputs for spike A.

- https://feeds.simplecast.com/54nAGcIl
- https://rss.art19.com/the-daily

## Skipped by the 400 KB fixture policy

Real and parseable, but not stored. Stress feeds are generated inside tests.

- https://www.propublica.org/feeds/propublica/main (684590 bytes)
- https://www.smashingmagazine.com/feed/ (1429384 bytes)
- https://alistapart.com/main/feed/ (401791 bytes)
- https://www.noahpinion.blog/feed (998003 bytes)
- https://www.astralcodexten.com/feed (656726 bytes)
- https://www.lennysnewsletter.com/feed (566847 bytes)
- https://thezvi.substack.com/feed (2360290 bytes)
- https://feeds.simplecast.com/BqbsxVfO (3556417 bytes)
- https://feeds.npr.org/510289/podcast.xml (2210426 bytes)
- https://feeds.megaphone.fm/darknetdiaries (1057705 bytes)
- https://feed.syntax.fm/rss (10006265 bytes)
- https://lexfridman.com/feed/podcast/ (2101434 bytes)
- https://www.theverge.com (937465 bytes)
- https://stratechery.com (639537 bytes)
- https://techcrunch.com (427010 bytes)
- https://www.youtube.com/@veritasium (3111212 bytes)

## Findings

- Reddit `.rss` returns 404 and 429 to this client, so the Reddit platform rule in Phase 1 needs a plan for authenticated or proxied access.
- YouTube `@handle` pages carry no `<link rel="alternate">`, so generic discovery cannot find their feeds. The channel feed URL works directly; the handle needs the Phase 1 platform rule (the channel id is in the page as `"externalId"`).
- Homepage-only inputs for large sites (theverge.com, stratechery.com, techcrunch.com) exceed the fixture size limit, so discovery is covered by synthetic pages in `packages/core/fixtures/pages` and by the live exit test.
