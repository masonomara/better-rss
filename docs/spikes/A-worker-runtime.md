# Spike A: can an Edge Function be the worker?

Status: **done.** The first half was measured locally under Deno 2.9.6; the hosted results below were measured on the Free plan of the hosted dev project on 2026-11-21.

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

## Hosted results (Free plan)

Deployed with `supabase functions deploy` (bundling through the import map works: the CLI uploaded `packages/core/src` and `packages/server/src`). `worker-spike` drained the real `pgmq` queue of 102 URLs (the fixture list plus three feeds near or over the 10 MB cap).

**Fresh feeds** (first ingest: real parsing and database writes; 85 feeds that parsed):

| Measure | Result |
|---|---|
| Parse + normalize, p50 | 7 ms |
| p95 | 78 ms |
| Max | 203 ms (Smashing Magazine, 1.4 MB) |
| 10 MB Syntax podcast feed | 168 ms parse, 416 ms database write, no limit hit |
| Fresh runs, wall clock | 5 feeds 2.1 s, 10 feeds 1.7 s, 20 feeds 2.7 s, 25 feeds 4.6 s, 40 feeds at concurrency 8 8.4 s |

**Matrix** (`docs/spikes/A-runs/`): n of 5, 10, 20 and 40 against concurrency 2, 4 and 8 all returned HTTP 200 with no `WORKER_LIMIT`. These twelve runs used already-ingested feeds (the unchanged path), so they measure fetch plus the hash check. 40 feeds took 8.0 s at concurrency 2, 5.6 s at 4 and 2.3 s at 8. A single request for all 102 URLs at concurrency 8 took 7.9 s and also succeeded.

**Failures** across the 102 URLs: 5 HTTP 404 (dead or moved feeds), 2 over the 10 MB cap (`too_large`), 1 Reddit 429, and 4 `no_feed` for homepage inputs (`example.com`, `ghost.org`, the YouTube `@handle` page, and one more).

CPU time is not reported in the response, so the CPU margin is inferred: the largest parse was 203 ms and no request hit the 2 s limit.

Two bugs only the hosted run could find, both fixed:

- The CLI applies migrations as its own login role, so tables did not get Supabase's default grants and `service_role` got `permission denied`. Migration `20261121000001_explicit_grants.sql` grants explicitly.
- `store.ts` threw Supabase's plain error object, which `ingestUrl` reported as `[object Object]`. It now throws real `Error`s.

With the new-style `sb_publishable_` and `sb_secret_` keys, `verify_jwt` has to be off, so the spike functions authenticate with an `x-spike-key` secret instead.

## Egress findings from this machine

- Reddit `.rss` returns 404 and 429 from both this machine and Supabase's network. Plan for authenticated access or drop it.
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

**Edge Function worker.** On the Free plan, 40 feeds in one invocation at concurrency 8 finish in 8 s and the largest parse was 203 ms, with no resource-limit errors in 17 runs. Keep batches modest and keep the 10 MB response cap (it also protects the 256 MB memory limit). `cli/worker.ts` is not needed.

Still to watch in Phase 1: CPU time is inferred rather than measured, publishers that block cloud IPs (Reddit; NPR and the Washington Post reset HTTP/2 connections to the extraction function), and the Free plan's 150 s wall clock, which is a long way off at these numbers.
