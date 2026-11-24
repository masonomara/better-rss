# TestFlight

## Ship a build

1. From the repo root: `git pull && sh scripts/testflight.sh`. It ends with `** EXPORT SUCCEEDED **`; the build uploads itself.
2. App Store Connect → Better RSS → TestFlight. Wait 10 to 30 minutes until the build leaves "Processing".
3. Alpha group → + → add the build. Open TestFlight on your phone and update.
4. Friends group → + → add the build.
   - First build only: fill **Test Information**. Beta description: "A calm, chronological RSS reader. Paste a site's link in Explore to follow it." Feedback email: the contact on the bot page. Privacy policy: `https://better-rss-seven.vercel.app/privacy`.
   - First build only: Submit for Beta App Review (usually under a day). Later builds usually skip review.
5. Friends → Testers → add their emails (first time only). They get an invite from TestFlight.

## Every day

1. Read in the app. Note anything that annoyed you the moment it happens: one line in `docs/alpha-notes.md` under **Friction** (what you expected, what happened).
2. A feed that fails in the URL box: add a row under **URLs that failed** with the URL and the line the app showed.
3. App Store Connect → TestFlight → **Feedback** and **Crashes**: copy anything new under **Friends**.
4. Ask a friend what they did and didn't open. One line each under **Friends**.

## Every week

- `ENV_FILE=.env.hosted pnpm worker:status --days 7`: runs, slowest run, errors, overdue feeds.
- PostHog: `add_feed_attempt` by `input_kind`. Paste the breakdown under **PostHog review**.
- Sort `docs/alpha-notes.md`: fix it, or move it to `docs/phase-2-carryover.md`.

## Exit

Two weeks of your own reading, friends a week or more, worker week green (earliest 2026-11-30 21:34 UTC). Then ask me to run the checklist and tag `phase-1`.
