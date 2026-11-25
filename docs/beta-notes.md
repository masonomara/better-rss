# Beta notes

Started when the Phase 2 build reached the first beta tester. One line per entry: the date, what you expected, what happened. The Phase 2 exit measures are in `05-phase-2-plan.md` §22.

## URLs that failed

| Date | URL | What the app showed |
|---|---|---|

## Friction

## Testers

## Weekly review

Each week: the topics report (`supabase/admin/topics.sql`), `requested_domains`, `ENV_FILE=.env.hosted pnpm worker:status --days 7`, `session_lost`, and tester feedback from TestFlight.

## Exit numbers

| Measure | Result | Pass |
|---|---|---|
| Guests who sign up (signup ÷ users active on 3+ days) | | ≥ 25% |
| Pasted URLs that resolve (found or discovered) | | ≥ 80% |
| New users who follow within 24 h | | ≥ 60% |
| First follows from search, Explore or a feed page | | ≥ 50% |
| Unassisted first-run sessions that followed within 5 minutes | | 2 of 3 |
| Unexplained `session_lost` | | 0 |
| `worker:status --days 14` | | Phase 1 §16.1 |
| Feeds demoted by hand, topics merged or renamed | | written down |
