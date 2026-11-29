# Launch (1.0)

Started when 1.0 reached the first App Store user. Daily and weekly checks come from `06-phase-3-plan.md` §20; the exit numbers from §25.

## PostHog dashboard: "1.0"

Create one dashboard with these insights (Product analytics → New insight). Filters use event properties only; no titles or URLs exist in any event.

| Insight | Type | Events and settings |
|---|---|---|
| Reader source mix | Trends, pie | `article_open`, breakdown by `source` (`feed`, `extracted`, `browser`, `offline`) |
| Reader to browser | Trends | `reader_to_browser` ÷ `article_open` where `mode = reader` (formula) |
| Extraction quality | Trends | `article_open` where `source = extracted`, average of `extract_score` |
| Aa usage | Trends, bar | `aa_change`, breakdown by `setting` |
| Where you left off | Trends, bar | `position_restore`, breakdown by `new_count` |
| Tag chips | Trends | `tag_chip` unique users ÷ weekly active users (formula) |
| Offline reads | Trends | `offline_open` |
| Inline Follow cards | Funnel | `inline_impression` → `follow` where `source = inline` (conversion within 1 hour) |
| Follow sources | Trends, bar | `follow`, breakdown by `source` |
| OPML | Trends | `opml_import` sum of `feeds`; `opml_export` count |
| Sign-in method | Trends, bar | `signup` and `login`, breakdown by `method` |
| Crashes | Trends | `$exception` where `fatal = true`, per day; divide by sessions for the rate |
| Sessions | Trends | unique `$session_id`, daily |

## Daily (first two weeks)

```
ENV_FILE=.env.production pnpm worker:status --days 1
```

Then `supabase/admin/sites.sql` (worst hosts), PostHog crashes, App Store Connect → Crashes, and `supabase/admin/guests.sql` against installs.

## Weekly

`supabase/admin/topics.sql`, `requested_domains`, `ENV_FILE=.env.production pnpm cost:report --days 7`, and the lowest-scoring extractions with at least three opens: add a `feed` or `browser` rule in `private.site_rules` for any host that's consistently bad.

## Log

| Date | Rollout % | Crash-free | worker:status | Notes |
|---|---|---|---|---|

## Exit numbers

| Measure | Result | Pass |
|---|---|---|
| Legal review (`docs/legal.md`) | | every question answered and acted on |
| Crash-free sessions (App Store Connect, cross-checked with PostHog) | | ≥ 99.5 % |
| Worker cost per 1,000 feeds (`docs/cost.md`) | | a number with its inputs |
| Reader source mix | | written down |
| p95 first-open extraction (from `worker:status`) | | written down |
| Aa usage, inline card follow rate, OPML imports, installs | | written down |
