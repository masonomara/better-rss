# TestFlight

## Ship a build

1. From the repo root: `git pull && sh scripts/testflight.sh`. It ends with `** EXPORT SUCCEEDED **`; the build uploads itself.
2. App Store Connect → Better RSS → TestFlight. Wait 10 to 30 minutes until the build leaves "Processing".
3. Alpha group → + → add the build. Open TestFlight on your phone and update.
4. Friends group → + → add the build.
   - First build only: fill **Test Information**. Beta description: "A calm, chronological RSS reader. Paste a site's link in Explore to follow it." Feedback email: the contact on the bot page. Privacy policy: `https://better-rss-seven.vercel.app/privacy`.
   - First build only: Submit for Beta App Review (usually under a day). Later builds usually skip review.
5. Friends → Testers → add their emails (first time only). They get an invite from TestFlight.

## Phase 2: the Beta group

1. App Store Connect → TestFlight → Beta group (external) → add testers by email, or turn on the public link with a limit of 200.
2. Test Information: beta description "A calm, chronological RSS reader. Search or paste a site in Explore, follow what you like, and sign up to keep it.", the feedback email, and the privacy policy URL `https://betterrss.app/privacy`.
3. Review Notes for the first build with sign-in: a demo email account (with a username, a few follows, a like and a bookmark in a collection), and a line that the app works without an account.
4. Add every build to Alpha first, then to Beta after a day on your phone.

## Hosted rollout order

1. `supabase db push --remote`, then `supabase db diff --linked` must print nothing.
2. `pnpm --filter @better-rss/classify exec wrangler deploy`, then `supabase functions deploy tagger delete-account worker add-feed --yes`, with `CLASSIFY_URL` and `CLASSIFY_KEY` set by `supabase secrets set`.
3. `ENV_FILE=.env.production pnpm catalog:seed supabase/seed/catalog.opml --explore` and the starter file, then `ENV_FILE=.env.production pnpm topics:tag` and review `supabase/admin/topics.sql`.
4. Auth: confirm email on, both email templates pasted, custom SMTP.
5. Then the app build. Old builds keep working: every migration only adds, and `favorites` stays as a view until the plan's Z.5.

## Every day

1. Read in the app. Note anything that annoyed you the moment it happens: one line in `docs/alpha-notes.md` under **Friction** (what you expected, what happened).
2. A feed that fails in the URL box: add a row under **URLs that failed** with the URL and the line the app showed.
3. App Store Connect → TestFlight → **Feedback** and **Crashes**: copy anything new under **Friends**.
4. Ask a friend what they did and didn't open. One line each under **Friends**.

## Every week

- `ENV_FILE=.env.production pnpm worker:status --days 7`: runs, slowest run, errors, overdue feeds.
- PostHog: `add_feed_attempt` by `input_kind`. Paste the breakdown under **PostHog review**.
- Sort `docs/alpha-notes.md`: fix it, or move it to `docs/phase-2-carryover.md`.

## Exit

Two weeks of your own reading, friends a week or more, worker week green (earliest 2026-11-30 21:34 UTC). Then ask me to run the checklist and tag `phase-1`.

## Source maps (crash stacks)

`scripts/testflight.sh` writes the release bundle's source map to `.build-logs/main.jsbundle.map` and prints its path. JS errors reach PostHog as `$exception` events with the minified stack, so upload the map for each build you ship:

1. Install the PostHog CLI once: `npm install -g @posthog/cli`, then `posthog-cli login`.
2. After a build: `posthog-cli sourcemap upload --directory .build-logs --release-name <build number>`.
3. Keep the build number from the script's last line; it is the `$app_build` on every event from that build.

Native crashes need nothing extra: App Store Connect → TestFlight → Crashes, and Xcode → Window → Organizer → Crashes.
