# Spike A: can an Edge Function be the worker?

Status: **local half done, hosted half blocked** (needs the hosted dev project from P3). Everything below was measured on this machine with Deno 2.9.6, which is the same runtime family as Supabase Edge Functions but **not** its resource limits or its network.

Documented limits (Supabase docs, retrieved 2026-11-20): 2 s CPU per request (async I/O excluded), 256 MB memory, 150 s (free) or 400 s (paid) wall clock.

## What was run

`scripts/deno/spike-a.ts` under Deno: parse and normalize all 79 snapshotted feeds, one generated 8.9 MB feed (40 items of 200 paragraphs), and the runtime checks.

| Measure | Result |
|---|---|
| Parse + normalize per feed, p50 | 7 ms |
| p95 | 43 ms |
| Max (179 KB Daring Fireball feed) | 49 ms |
| 79 feeds total | 955 ms |
| Generated 8.9 MB feed | 577 ms |
| Process RSS after all of the above | 223 MB |

## Runtime checks (A.4)

| Check | Result |
|---|---|
| `sanitize-html`, `htmlparser2`, `feedsmith`, `entities` load via `npm:` | ok |
| `node:dns/promises` `lookup` inside `safeFetch` | ok (reached daringfireball.net) |
| `redirect: 'manual'` returns the 3xx so each hop is checked | ok (2 hops, canonical URL tracked) |
| SSRF guard blocks `169.254.169.254` | ok |
| `TextDecoder` for `iso-8859-1` and `windows-1252` | ok |
| `deno check` of all three functions with the generated import maps | ok |

## Not verifiable here

- **A.3 bundling.** `supabase functions deploy` has to pull `packages/core/src` and `packages/server/src` in through the import map. The CLI source walks import-map paths and includes relative `../` targets, so it should work, but no deploy has run. If it fails, copy `packages/*/src` into `supabase/functions/_shared/` before deploy.
- **Real CPU and memory under the hosted limits** (A.6), and **egress from Supabase IPs** (A.7). `docker`/`supabase functions serve` is also unavailable, so the queue-driven `worker-spike` has only been type-checked.

## Egress findings from this machine

- Reddit `.rss` returned 404 (`/r/technology`) and 429 (`/r/programming`). Expect the same or worse from a data-centre IP.
- YouTube `@handle` pages contain no `<link rel="alternate">`, so generic discovery cannot resolve them. The page does carry the channel id as `"externalId"`, so the Phase 1 YouTube rule is a small regex.
- Three feeds exceed the 10 MB cap or sit just under it: `feeds.simplecast.com/54nAGcIl`, `rss.art19.com/the-daily`, `feed.syntax.fm/rss` (10.0 MB). They are the stress inputs for the hosted run.

## Cost projection (A.8)

Invocations per month = feeds × (24 h ÷ mean interval) × 30 ÷ batch size. With a batch of 20:

| Feeds | Mean interval 1 h | 2 h | 6 h |
|---|---|---|---|
| 1,000 | 36,000 | 18,000 | 6,000 |
| 10,000 | 360,000 | 180,000 | 60,000 |
| 100,000 | 3,600,000 | 1,800,000 | 600,000 |

CPU per invocation at the measured p50 is about 20 × 7 ms = 0.14 s, and about 0.9 s at p95, against a 2 s limit. Compare these counts against the current Supabase quota and overage price before committing; that pricing was not checked here.

## Decision

**Provisional: Edge Function worker.** The measured CPU leaves a wide margin and the whole pipeline runs under Deno. Three things can still overturn it, and each needs the hosted project:

1. the deploy bundle fails (A.3);
2. real batches hit `WORKER_LIMIT` (A.6), most likely on the two feeds over 10 MB or on memory (RSS reached 223 MB here, 256 MB is the cap);
3. publishers block Supabase egress (A.7).

If any of them hits, `cli/worker.ts` (the loop in §10 of the plan) runs the same `ingestUrl` on a Node host, and the DNS-pinning and connect-timeout follow-ups apply there.
