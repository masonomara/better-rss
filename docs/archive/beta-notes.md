# Beta notes

Started when the Phase 2 build reached the first beta tester. One line per entry: the date, what you expected, what happened. The Phase 2 exit measures are in `05-phase-2-plan.md` §22.

## URLs that failed

| Date | URL | What the app showed |
|---|---|---|

## Friction

When I am looking at a feed, when i scroll apst the hero section the feed information and especcially the action button shoudl appear at the ehader so i know what im looking at

Im hitting a bug where the feed is NOT SHOWN in chronologicla order liek it must be shown in

the library shoudl have little rounded squar eicons next to all of them. Liked shoudl have a heart icon (lucide icons or whatver), bookmarks shoudl ahve the bookmark icon, and then users shoudl eb abel to pick an icon and color for all of the colelctiosnt ehy create

the arcticle cards shoudl have the article publisher's icon on it

if i follow a stream from the explore page that stre should not immediately disappeear ffrom the explor apge, maybe on a refresh or soemthign it shoud.

on the account pag ethe feeds shoudl jsut be there, or at least like the top 6 and then a view more jsut so we have some flavor on that page

the log in screena nd the sign up page ar eincomprehensible, alsmot the same, evaluate a better UX flow and lets try to make that a little cleaner, either more distinguished or rip it apart and do it better (i prefer the second, cutting edge)
## Testers

## Weekly review

Each week: the topics report (`supabase/admin/topics.sql`), `requested_domains`, `ENV_FILE=.env.production pnpm worker:status --days 7`, `session_lost`, and tester feedback from TestFlight.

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
