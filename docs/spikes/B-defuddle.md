# Spike B: where does Defuddle run?

Status: **done.** Node, local Deno and the hosted Edge Function (Free plan) were all exercised.

Setup: 40 article URLs, 36 picked from the snapshotted feeds (one per host, items whose feed content is under 150 words) and 4 hand-picked docs and Substack-style pages (`docs/spikes/B-urls.txt`). `extract()` in `packages/server/src/extract.ts` runs linkedom + Defuddle (`0.19.6`), sanitizes the result, and scores it as `min(1, words/300) × (1 − linkDensity)`.

## Reachability

6 of 40 pages could not be fetched at all: WSJ (401), Medium, NYT and The Economist (403), NPR and Washington Post (connection failed). 35 of 40 succeeded under Deno, so at least one of the six is intermittent rather than blocked. For paywalled and bot-blocking publishers the reader falls back to the feed's own content, which is what the plan says.

## Timings (extract step only, after fetch)

| Runtime | p50 | p95 | max | Notes |
|---|---|---|---|---|
| Node, first run | 467 ms | 2006 ms | 2328 ms | cold: includes first-use JIT |
| Node, second run | 127 ms | 772 ms | 1623 ms | warm |
| Deno 2.9.6, cold process | 179 ms | 886 ms | 1169 ms | concurrency 2; process RSS reached **301 MB** |

The memory figure is the one to respect: 301 MB is over the 256 MB Edge Function cap, even though that is a whole-process number for 40 pages.

## Hosted Edge Function

`extract-spike` on Supabase, one page per request, all 40 URLs (`docs/spikes/B-edge/`): every request returned HTTP 200, 34 pages extracted and the same 6 failed (WSJ 401, Medium, NYT and The Economist 403, NPR and the Washington Post reset the HTTP/2 connection). Extraction time was **p50 163 ms, p95 765 ms, max 928 ms**, and peak heap was 43 MB.

Sending all 40 URLs in **one** request at concurrency 2 failed with `WORKER_RESOURCE_LIMIT` (HTTP 546). So the limit is per invocation: one page per request works, batches do not.

## Quality labels

Labeled by reading each result (`B-labels.json`, outputs in `B-outputs/`): **27 good, 5 partial, 2 bad** of 34.

- Partial: a GitHub release page (mostly UI text), a Slashdot story with its comment widget, a Stratechery free preview with the subscribe upsell, a heise buyer's guide that includes a list of other guides, and a Le Monde paywall teaser.
- Bad: a dancarlin.com product page (book prices) and a Mastodon post that needs JavaScript (empty).

| id | host | words | link density | score | ms | label |
|---|---|---|---|---|---|---|
| 01 | 9to5mac.com | 2272 | 0.09 | 0.91 | 134 | good |
| 02 | aeon.co | 3796 | 0.00 | 1.00 | 55 | good |
| 03 | css-tricks.com | 817 | 0.01 | 0.99 | 57 | good |
| 04 | daringfireball.net | 77 | 0.12 | 0.23 | 23 | good |
| 06 | arstechnica.com | 755 | 0.04 | 0.96 | 57 | good |
| 07 | bbc.co.uk | 795 | 0.01 | 0.99 | 95 | good |
| 08 | dancarlin.com | 331 | 0.03 | 0.97 | 235 | bad |
| 11 | github.com | 64 | 0.23 | 0.16 | 337 | partial |
| 12 | hachyderm.io | 30 | 0.32 | 0.07 | 96 | good |
| 13 | m-slee.netlify.app | 1913 | 0.00 | 1.00 | 39 | good |
| 14 | dnscrypt.info | 1322 | 0.06 | 0.94 | 44 | good |
| 15 | martinfowler.com | 6803 | 0.02 | 0.98 | 80 | good |
| 16 | mastodon.social | 0 | 1.00 | 0.00 | 96 | bad |
| 18 | overreacted.io | 7391 | 0.02 | 0.98 | 176 | good |
| 19 | phys.org | 875 | 0.01 | 0.99 | 108 | good |
| 21 | games.slashdot.org | 178 | 0.10 | 0.53 | 231 | partial |
| 22 | simonwillison.net | 86 | 0.02 | 0.28 | 29 | good |
| 23 | stackoverflow.blog | 2822 | 0.07 | 0.93 | 65 | good |
| 24 | stratechery.com | 638 | 0.08 | 0.92 | 184 | partial |
| 25 | techcrunch.com | 728 | 0.05 | 0.95 | 127 | good |
| 26 | web.dev | 1249 | 0.07 | 0.93 | 254 | good |
| 27 | aljazeera.com | 444 | 0.04 | 0.96 | 113 | good |
| 28 | asahi.com | 422 | 0.13 | 0.87 | 191 | good |
| 30 | elpais.com | 732 | 0.07 | 0.93 | 161 | good |
| 31 | engadget.com | 443 | 0.03 | 0.97 | 92 | good |
| 32 | heise.de | 5191 | 0.04 | 0.96 | 1623 | partial |
| 33 | kalzumeus.com | 5608 | 0.04 | 0.96 | 79 | good |
| 34 | kdnuggets.com | 2575 | 0.01 | 0.99 | 112 | good |
| 35 | lemonde.fr | 231 | 0.06 | 0.72 | 741 | partial |
| 36 | macrumors.com | 55 | 0.00 | 0.18 | 377 | good |
| 37 | react.dev | 2813 | 0.01 | 0.99 | 772 | good |
| 38 | developer.mozilla.org | 3188 | 0.06 | 0.94 | 244 | good |
| 39 | astralcodexten.com | 5648 | 0.02 | 0.98 | 231 | good |
| 40 | stripe.com | 1803 | 0.01 | 0.99 | 588 | good |

## Score threshold

Fallback to the feed's content when `score < threshold`:

| Threshold | good accepted / fallback | partial accepted / fallback | bad accepted / fallback |
|---|---|---|---|
| 0.1 | 26 / 1 | 5 / 0 | 1 / 1 |
| 0.2 | 25 / 2 | 4 / 1 | 1 / 1 |
| **0.3** | 23 / 4 | 4 / 1 | 1 / 1 |
| 0.5 | 23 / 4 | 4 / 1 | 1 / 1 |

**Choose 0.3.** It sends only empty pages and genuinely short posts to the fallback. The four good pages it rejects (Daring Fireball, a Mastodon post, Simon Willison, a MacRumors deal) are under 90 words, so the feed's own content is the same text anyway. The score cannot catch pages that are long but wrong (the product page scored 0.97, the heise guide 0.97), so a high score is not proof of a good extraction.

Finding fixed along the way: `wordCount` counted Japanese text as 19 words for a full article, which gave asahi.com a score of 0.06. CJK characters now count at two per word (`packages/core/src/text.ts`).

## Decision

**Run extraction as an Edge Function, one page per request.** Single-page requests are comfortably inside the limits (p95 765 ms, 43 MB heap) and the batch failure shows the boundary, so the function must never take more than one URL. This replaces the earlier Node-host recommendation, which was based on a cold Node p95 of 2 s and a 301 MB Deno process that had run 40 pages in one go. Keep the Node option only if real traffic shows pages that exceed the limits.

## Phase 3 reminders

- Store the result in a table that `anon` and `authenticated` cannot SELECT, served through an RPC (AGENTS.md invariant 7).
- Choose and enforce a TTL.
- Legal review before launch.
- Pin Defuddle: it publishes several releases a day, and Deno refuses versions newer than 24 hours.
