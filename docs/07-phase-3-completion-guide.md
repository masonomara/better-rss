# 07 — Phase 3 completion guide: what you do to ship iOS 1.0

Companion to `06-phase-3-plan.md`. As of 2026-11-29 all the code is written and committed on branch `phase-3` (7 commits, not pushed). Typecheck, the Deno check and 839 tests pass. What is left needs you: your accounts, your phone, money, a lawyer, App Store Connect, and the production database.

## The goal of this phase

Turn the closed beta into a public App Store release of **Better RSS 1.0**: every article reads well (server-side extraction), the app feels like Notes (Aa sheet, "You left off here", offline bookmarks, native menus), people can bring their feeds (OPML), sign-in is one passwordless screen, and the release passes legal review and App Review.

It ends when three things are true 14 days after the rollout reaches 100 %: the legal review is answered and acted on, crash-free sessions are at least 99.5 %, and you know what the worker costs per 1,000 feeds.

## How to use this guide

- Do the parts in order. Each step has **Do**, **Needs** and **Check**. Don't start the next step until the check passes.
- A step marked **(wait)** starts a slow process; do other steps while it runs.
- Commands run from the repo root, `~/Documents/better-rss`, unless a step says otherwise.
- When a step finishes, tell me ("S12 done: output …") and I'll tick the matching box in the plan and fix anything that fails. Each step lists the plan task IDs it closes.
- Never paste secret values (service keys, `CLASSIFY_KEY`, API keys, passwords) into chat or commit them. Paste only the non-secret output a check asks for.

## Dependency map

```
Part 1 accounts ─▶ Part 2 staging ─▶ Part 3 test on staging ─┐
Part 4 lawyer (start now, runs in parallel) ──────────────────┼─▶ Part 5 production ─▶ Part 6 build ─▶ Part 7 Beta week
Part 8 App Store Connect forms (anytime before Part 9) ───────┘                                            │
                                                                       Part 9 review + release ◀──────────┘
                                                                       Part 10 exit + wrap-up
```

Start Part 4 (the lawyer) and Part 8 (forms) on day 1. They are the slowest waits.

---

# Part 0. Get oriented (10 minutes)

### S1. Push the branch and look at it

**Do**
```
cd ~/Documents/better-rss
git status --short
git branch --show-current
git push -u origin phase-3
```

**Needs:** the repo, GitHub access.

**Check**
- `git status --short` prints only the untracked `docs/Screenshot 2026-11-28 …png` (leave it; never commit it).
- The branch is `phase-3`.
- On github.com the `phase-3` branch exists and CI (Actions) goes green within about 3 minutes. If CI is red, stop and send me the failing job's log.

### S2. Finish Phase 2 first (plan P1)

**Do**
1. Open `docs/beta-notes.md`, section **Exit numbers**. Fill every row of the table with the measured result (PostHog and Supabase queries are listed in `docs/05-phase-2-plan.md` §22). Write the start and end dates of the beta.
2. If the numbers pass, tag it. Phase 2's code is already inside `phase-3`, so tag the commit `phase-3` branched from:
   ```
   git tag phase-2 2052248
   git push origin phase-2
   ```
   (`2052248` is the merge commit of Phase 2 on `master`. If you've since merged more to `master`, ask me which commit to tag.)

**Needs:** about two weeks of beta with at least 50 testers (the Phase 2 exit rule). If the beta isn't over, you can still do Parts 1–4 now. Parts 5 onward wait.

**Check:** `git tag --list phase-2` prints `phase-2`, and `docs/beta-notes.md` has no blank cells in **Exit numbers**. Closes P1.

---

# Part 1. Accounts and money (about 1 hour, mostly clicking)

### S3. Upgrade the production project to Pro (plan P3)

**Do**
1. Open https://supabase.com/dashboard → project **better-rss** → **Settings → Billing**.
2. Change the plan to **Pro**. Leave spend cap on unless you have a reason not to.
3. **Database → Backups**: confirm daily backups are listed.

**Needs:** a card; $25/month plus usage.

**Check:** Billing shows **Pro**, and Backups lists at least one scheduled daily backup. Closes P3.

### S4. Get a YouTube Data API key (plan P4)

**Do**
1. Open https://console.cloud.google.com → create a project named `better-rss` (or reuse the one with your Google sign-in client).
2. **APIs & Services → Library** → search **YouTube Data API v3** → **Enable**.
3. **APIs & Services → Credentials → Create credentials → API key**. Open the new key → **API restrictions → Restrict key → YouTube Data API v3** → Save.
4. Copy the key somewhere private (a password manager).

**Needs:** a Google account. Free (10,000 quota units a day; this app uses about 1,440).

**Check:** this prints JSON containing `"duration"` (replace `KEY`):
```
curl -s "https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=dQw4w9WgXcQ&key=KEY" | head -20
```
If it says `API key not valid` or `accessNotConfigured`, wait two minutes after enabling and retry. Closes P4. (Without a key the app still works; video cards just show no duration.)

### S5. Confirm every tester is on a Phase 2 build (plan P5)

**Do:** App Store Connect → Better RSS → **TestFlight** → **Builds** and the **Testers** list for Alpha and Beta. Note the oldest build number any tester has installed.

**Needs:** App Store Connect access.

**Check:** no tester is on a build older than the Phase 2 builds (anything before the `favorites`→`likes` rename). If someone is, ask them to update, or remove them. This matters because the first Phase 3 production migration deletes the old `favorites` view and an old build would break. Closes P5.

### S6. Get a 6.9" screenshot device (plan P7) and decide the listing copy (P8)

**Do**
1. Screenshots: use the **iPhone 17 Pro Max** simulator (Xcode → Window → Devices and Simulators → Simulators → +) or a 6.9" iPhone. Nothing to install yet.
2. Read the listing draft in `docs/app-store.md` (name, subtitle, keywords, description). Edit anything you want to change in that file.

**Check:** `docs/app-store.md` reads the way you want it to appear in the App Store; the 6.9" simulator appears in Xcode's device list. Closes P7 and P8.

---

# Part 2. Create and prepare the staging project (about 1.5 hours)

Why: schema and function changes must reach staging first (plan D21), and the simulator tests in Part 3 need a safe backend.

### S7. Create the staging project (plan 0.3)

**Do**
1. Supabase dashboard → **New project** → name `better-rss-staging`, **same region as production**, a strong database password (save it in your password manager), **Free** plan.
2. Wait for it to finish provisioning (a few minutes). **(wait)**
3. **Project Settings → General**: copy the **Project ID** (a 20-letter string, the "ref").
4. **Project Settings → API Keys**: copy the **Project URL**, the **publishable** key (`sb_publishable_…`) and the **secret** key (`sb_secret_…`).
5. Create `~/Documents/better-rss/.env.staging` (it is git-ignored) with exactly:
   ```
   SUPABASE_URL=https://<ref>.supabase.co
   SUPABASE_ANON_KEY=<publishable key>
   SUPABASE_SERVICE_ROLE_KEY=<secret key>
   CLASSIFY_URL=
   CLASSIFY_KEY=
   ```
   (The two `CLASSIFY_` lines are filled in at S11.)

**Check:** `grep -c "" .env.staging` prints 5, and this prints `[]` or a JSON list (not an auth error):
```
set -a; . ./.env.staging; set +a
curl -s "$SUPABASE_URL/rest/v1/feeds?select=id&limit=1" -H "apikey: $SUPABASE_ANON_KEY"
```
Part of 0.3.

### S8. Enable what the cron jobs need (about 3 minutes)

**Do:** dashboard (staging) → **Database → Extensions** → search and enable **pg_cron**, **pg_net**, and **pgmq** (and confirm **supabase_vault** is on). The migrations also try to create them; enabling first avoids a permission error.

**Check:** all four show as enabled.

### S9. Push every migration to staging (plan 0.4)

**Do**
```
supabase link --project-ref <staging ref>
supabase db push --dry-run
```
Read the dry-run list: it must list every file in `supabase/migrations/` (about 26 migrations, ending `20261215000007_phase3_cron.sql`). Then:
```
supabase db push
supabase migration list
```

**Needs:** the Supabase CLI logged in (`supabase login`), the staging database password.

**Check:** `supabase migration list` shows every migration in both the Local and Remote columns, with no blank Remote cell. If a migration fails, send me the error; do not edit files in the dashboard.

### S10. Create the Vault secrets and function secrets on staging (plan 0.5, first half)

**Do**
1. Make a worker key: `openssl rand -hex 32` (copy the output).
2. Dashboard (staging) → **SQL Editor** → run (use your own values; keep the quotes):
   ```sql
   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
   select vault.create_secret('<the 64-character key>', 'worker_key');
   ```
3. Set the matching Edge Function secret:
   ```
   supabase secrets set WORKER_KEY=<the same 64-character key> --project-ref <staging ref>
   ```
4. Optional now, needed at S27: `supabase secrets set YOUTUBE_API_KEY=<key from S4> --project-ref <staging ref>`.

**Check:** SQL Editor: `select name from vault.decrypted_secrets;` returns `project_url` and `worker_key`; and `supabase secrets list --project-ref <staging ref>` lists `WORKER_KEY` (values are hidden).

### S11. Deploy a staging classify Worker (plan 0.5, second half)

**Do**
1. Deploy a second Worker for staging so it never shares a key with production:
   ```
   pnpm --filter @better-rss/classify exec wrangler deploy --name better-rss-classify-staging
   ```
   Copy the URL it prints (`https://better-rss-classify-staging.<you>.workers.dev`).
2. Make a key and store it on the Worker:
   ```
   openssl rand -hex 32
   pnpm --filter @better-rss/classify exec wrangler secret put CLASSIFY_KEY --name better-rss-classify-staging
   ```
   (paste the key when asked.)
3. Give the same URL and key to Supabase and to `.env.staging`:
   ```
   supabase secrets set CLASSIFY_URL=<worker url> CLASSIFY_KEY=<key> --project-ref <staging ref>
   ```
   Edit `.env.staging` and fill the two `CLASSIFY_` lines.

**Needs:** `wrangler login` already done (plan P5 from Phase 2).

**Check:** this returns a JSON body mentioning `safety` or `categories` rather than `unauthorized` (replace the two values):
```
curl -s -X POST "<worker url>" -H "x-classify-key: <key>" -H "content-type: application/json" \
  -d '{"title":"Ars Technica","description":"News about technology","items":["Kindle review"]}'
```
If the body shape is rejected (`bad request`), it still proves the key works; a `401/forbidden` means the key is wrong. Closes the Worker half of 0.5.

### S12. Deploy the Edge Functions to staging (plan 0.5)

**Do**
```
supabase functions deploy worker add-feed article importer tagger delete-account apple-token --project-ref <staging ref> --yes
```

**Check:** `supabase functions list --project-ref <staging ref>` shows all seven as ACTIVE, and this returns `unauthorized` (proving the guard works; a 404 means it didn't deploy):
```
set -a; . ./.env.staging; set +a
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SUPABASE_URL/functions/v1/importer"
```
It must print `401`.

### S13. Turn on the Auth settings staging needs

**Do:** dashboard (staging) → **Authentication**:
1. **Sign In / Providers → Allow anonymous sign-ins: ON** (guests).
2. **Sign In / Providers → Email: Confirm email ON**.
3. **Emails → Templates**: open **Change Email Address** and paste the contents of `supabase/templates/email-change.html`; open **Magic Link** and paste `supabase/templates/magic-link.html`. Set both subjects to `Your Better RSS code`. Save each.
4. You don't need Apple, Google or custom SMTP on staging. Staging's built-in mail only sends a few emails an hour, and only to addresses on your Supabase team, so test with your own email.

**Check:** the dashboard shows both templates saved. Part of 11.9 (staging half).

### S14. Seed staging and tag it (plan 0.6)

**Do**
```
ENV_FILE=.env.staging pnpm catalog:seed supabase/seed/starter.opml --explore
ENV_FILE=.env.staging pnpm catalog:seed supabase/seed/catalog.opml --explore
ENV_FILE=.env.staging pnpm topics:tag
```
The catalog seed takes several minutes; tagging takes longer. **(wait)**

**Check**
```
ENV_FILE=.env.staging pnpm worker:status
```
prints a `feeds` line with a count over 300 and a `runs` line with runs above 0 within a few minutes (the cron worker is running). In SQL Editor (staging): `select name, feeds from private.visible_topics order by feeds desc;` returns several topics. Closes 0.6.

### S15. Prove staging's access rules (plan 1.24 staging half, 3.14)

**Do**
```
set -a; . ./.env.staging; set +a
for rpc in article_source record_extraction allow_article videos_missing_duration record_durations claim_imports finish_import; do
  printf "%-26s %s\n" $rpc "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$SUPABASE_URL/rest/v1/rpc/$rpc" -H "apikey: $SUPABASE_ANON_KEY" -H 'content-type: application/json' -d '{}')"
done
curl -s -o /dev/null -w "reading_state %{http_code}\n" "$SUPABASE_URL/rest/v1/reading_state" -H "apikey: $SUPABASE_ANON_KEY"
curl -s -o /dev/null -w "preferences %{http_code}\n" "$SUPABASE_URL/rest/v1/preferences" -H "apikey: $SUPABASE_ANON_KEY"
```

**Check:** every line is a 4xx (401, 403 or 404), never 200. Closes the staging halves of 1.24, 3.8 (also run `select jobname, status from cron.job_run_details d join cron.job j using (jobid) order by start_time desc limit 10;` in SQL Editor after ten minutes and see `succeeded` for `import-feeds` and `feed-worker`) and 3.14. Milestone **M1/M2** are reached when this passes.

---

# Part 3. Test everything on staging (about half a day)

### S16. Point the Debug app at staging

**Do:** edit `apps/mobile/src/lib/config.ts` and fill in the staging line with your staging URL and publishable key:
```ts
const staging = { url: 'https://<ref>.supabase.co', anonKey: 'sb_publishable_…' };
```
Release builds ignore this (`__DEV__` is false), so it is safe to commit.

**Check:** `pnpm typecheck` passes.

### S17. Run the app on the simulator against staging

**Do** (two Terminal windows, both in the repo):
```
# window 1
pnpm install
pnpm --filter @better-rss/mobile start
# window 2
cd apps/mobile/ios && pod install && cd ..
pnpm ios --simulator "iPhone 17 Pro"
```
The first build takes several minutes. **(wait)**

**Check:** the app opens on a Feed of the starter feeds. If you see a red error screen, copy its text and send it to me.

### S18. Work through the simulator checks

**Do:** for each row, do the action; the **Pass** column in `docs/06-phase-3-plan.md` §21 is the check. Run them on the simulator now; the ones marked phone-only wait for Part 7.

| Check | Task | What to do | Where |
|---|---|---|---|
| R1 | 4.8 | Open 6 articles from different publishers in the Feed | simulator |
| R2 | 4.8 | Find a WSJ or NYT article (follow `wsj.com` in Explore), open it twice | simulator |
| R3 | 5.10 | Reader → Aa → change size, theme, font, spacing | simulator |
| R4 | 5.10 | Stop the app (Cmd+Shift+H, swipe it away), reopen | simulator |
| P1, P2 | 6.12 | Read, leave the Feed tab, come back after new items arrive | simulator |
| H1 | 6.12 | In staging SQL: `update public.feeds set health='failing', last_success_at=now()-interval '3 days' where title='<a feed you follow>';` then open its page | simulator |
| T1 | 6.12 | Library → follow a few feeds → Feeds → … → Tags, make two tags | simulator |
| U1 | 10.12 | Long-press a card; tap "…" | simulator |
| U5 | 10.12 | Fresh guest: Erase the simulator or delete the app; follow nothing | simulator |
| A3, A4 | 11.10 | Profile → Continue → email → code (the code is emailed to you) | simulator |

**Check:** each row's **Pass** text in §21 is true. For anything that isn't, write what you saw and tell me; I'll fix it and re-run the tests. Closes 4.8, 5.10, 6.12, 10.12 and the simulator part of 11.10 when every row passes.

### S19. YouTube durations (plan 8.5, 3.5)

**Do**
1. Make sure S10 step 4 ran (`YOUTUBE_API_KEY` is set on staging).
2. In the app, Explore → search `kurzgesagt` → Follow.
3. Wait 5 minutes (the worker runs each minute and fills up to 50 videos).
4. Pull to refresh the Feed.

**Check:** the video cards show a 16:9 thumbnail without black bars and a duration badge like `8:41`. In staging SQL: `select count(*) from public.items where duration_s > 0;` is above 0. Closes 3.5, 8.5 (Y1).

### S20. OPML (plan 9.8, 3.7)

**Do**
1. Export an OPML from another reader you use, or use `supabase/seed/starter.opml`. AirDrop or email it to the simulator (drag the file onto the simulator window and choose Files).
2. In the app: Profile → View all → **Import OPML** → pick the file.

**Check:** an alert says "Following N" and "Adding M more"; within a few minutes the "Adding M feeds…" line counts down and the follows appear. Folders become tags. Then **Export OPML** and confirm the share sheet offers Save to Files. In staging SQL: `select status, count(*) from private.import_queue group by 1;` shows `followed`. Closes 3.7 and the simulator part of 9.8.

### S21. Send me the staging results

**Do:** tell me "Part 3 done" with any failures. I'll tick 3.3, 3.5, 3.7, 3.8, 3.14, 4.8, 5.10, 6.12, 8.5, 10.12 and the simulator part of 11.10, and write any fixes.

**Check:** the plan shows those boxes ticked.

---

# Part 4. Legal review (start now; runs in parallel)

### S22. Book the lawyer (plan P2)

**Do**
1. Find a media or internet lawyer who does fixed-fee app reviews (ask in a local startup community, or use a service like UpCounsel or Clerky's directory).
2. Email them: who you are; that you're launching a free RSS reader app on iOS; that it shows a readable copy of a public article when the reader opens it; and that you want a one-time review before launch. Attach `docs/legal.md`, and links to `/privacy`, `/terms`, `/contact` on betterrss.app.
3. Book a meeting before your planned release date. Allow a week or more.

**Check:** a calendar invite exists. Closes P2.

### S23. The review (plan 14.1–14.6)

**Do**
1. Have the meeting. Work through the eight questions in `docs/legal.md`. Write each answer and the action it implies into that file (columns **Answer** and **Action**).
2. For each action, tell me what they advised. Likely ones and what I do:
   - A different cache window → I change the 30 days in `supabase/migrations`' prune job and `/privacy`.
   - Honor `robots.txt`/`X-Robots-Tag: noarchive` → I add it to the `article` function and tests (14.4).
   - A DMCA agent → you register at https://www.copyright.gov/dmca-directory/ (about $6) and I put the address on `/contact` (14.5).
   - Edits to `/privacy` and `/terms` → I edit `apps/web/app/privacy/page.tsx` and `terms/page.tsx`.
3. After my changes merge to `master`, Vercel deploys the website automatically.

**Check:** every row of `docs/legal.md` has an answer and an action, and each action is done or explicitly rejected in writing. Open `https://betterrss.app/privacy` on your phone and read it: it mentions extraction, the 30-day copy, offline copies, crash data and OPML. Closes 14.1–14.6 and milestone **M3**. **This step blocks Part 9, not Parts 5–7.**

---

# Part 5. Deploy to production (after Part 3 passes; about 1 hour)

This touches real users' data. Do it only after S18–S20 pass and S5 is clean. Old app builds keep working: every migration only adds, and `favorites` is the one removal (that's why S5 matters).

### S24. Back up and dry-run production (plan 16.1)

**Do**
1. Dashboard (production) → **Database → Backups → Create a backup now** (or confirm last night's exists).
2. Link to production and dry-run:
   ```
   supabase link --project-ref seccglhfnotgwyoztdsh
   supabase db push --dry-run
   ```

**Check:** the dry-run lists exactly the eight files `20261215000000` … `20261215000007` (no more, no fewer). If it lists anything else, stop and send it to me.

### S25. Push the migrations to production (plan 16.1, 16.2)

**Do**
```
supabase db push
supabase migration list
```

**Check:** `migration list` shows all eight new migrations in the Remote column. In production SQL Editor: `select to_regclass('public.reading_state'), to_regclass('public.favorites');` returns `reading_state` and `NULL`. Then the surface check (replace with production's URL and publishable key from `.env.production`):
```
set -a; . ./.env.production; set +a
for rpc in article_source record_extraction allow_article videos_missing_duration record_durations claim_imports finish_import; do
  printf "%-26s %s\n" $rpc "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$SUPABASE_URL/rest/v1/rpc/$rpc" -H "apikey: $SUPABASE_ANON_KEY" -H 'content-type: application/json' -d '{}')"
done
```
Every line must be 4xx. Closes 16.1, 16.2.

### S26. Deploy the functions to production (plan 16.3)

**Do**
```
supabase functions deploy worker add-feed article importer tagger delete-account apple-token --yes
```

**Check:** `supabase functions list` shows all seven ACTIVE; the `importer` curl from S12 against the production URL prints `401`. Then watch the worker for an hour: `ENV_FILE=.env.production pnpm worker:status --days 1` shows runs rising and `errors 0`. The user agent in outbound requests is now `BetterRSS/1.0 (+https://betterrss.app/contact)`. Closes 16.3.

### S27. Production secrets and email template (plan 16.4, 11.9)

**Do**
1. `supabase secrets set YOUTUBE_API_KEY=<key from S4>`
2. Dashboard (production) → **Authentication → Emails → Templates → Magic Link**: paste `supabase/templates/magic-link.html`, subject `Your Better RSS code`, Save. (The Change Email Address template was pasted in Phase 2.)
3. The cron jobs (`import-feeds`, `prune-extractions`) came with the migration; confirm they exist.

**Check:** SQL Editor (production): `select jobname, schedule from cron.job order by jobname;` lists `feed-worker`, `import-feeds`, `prune-extractions`, `prune-guests`, `prune-worker-runs`, `tag-feeds`. After 5 minutes, `select jobname, status from cron.job_run_details d join cron.job j using (jobid) order by start_time desc limit 10;` shows `succeeded`. Closes 16.4 and 11.9.

### S28. Let it run for 24 hours (plan 16.5)

**Do:** over the next day, run `ENV_FILE=.env.production pnpm worker:status --days 1` a few times. Open the Phase 2 TestFlight build on your phone and use it (follow, bookmark, like, sign out/in).

**Check:** no worker errors, no overdue feeds, and the Phase 2 build still works. Tell me "production is clean" and I'll tick 16.5.

---

# Part 6. Build 1.0 and put it on TestFlight (about 1 hour plus waits)

### S29. Merge the code to `master`

**Do**
1. On GitHub open a pull request `phase-3` → `master`. Title "Phase 3". Wait for CI green. Merge with a **merge commit**.
2. Locally:
   ```
   git checkout master
   git pull
   git log --oneline -3
   ```
   (Vercel redeploys the website from `master`, including the updated `/privacy`, `/terms` and `/contact`. If legal review (S23) isn't done yet, hold this merge and build from the `phase-3` branch instead.)

**Check:** `git log` shows the merge commit; `https://betterrss.app/privacy` mentions the 30-day readable copy.

### S30. Upload the 1.0 build (plan 15.8)

**Do**
1. Xcode → Settings → Accounts: make sure your Apple ID is signed in.
2. In the repo (on `master`):
   ```
   sh scripts/testflight.sh
   ```
3. Restore the two files the script rewrites (the build number), so they don't get committed:
   ```
   git restore apps/mobile/ios
   ```
   (Do that only if `git status` shows only the build-number change in `project.pbxproj` and `Info.plist`.)

**Needs:** your phone isn't needed; the script archives and uploads on its own.

**Check:** the script's last lines are `** EXPORT SUCCEEDED **` and `Build <number> exported. JS source map: …`. Write the build number down. In App Store Connect → TestFlight the build appears under **1.0.0** and stops saying "Processing" after 10–30 minutes. **(wait)**

### S31. Upload the source map (plan 13.4)

**Do**
```
npm install -g @posthog/cli
posthog-cli login
posthog-cli sourcemap upload --directory .build-logs --release-name <build number>
```
(Follow the CLI's prompts for your PostHog project and a personal API key.)

**Check:** the CLI prints a success line; in PostHog → Error tracking → Symbol sets the release appears. Closes 13.4.

### S32. Give it to yourself first, then the Beta group (plan 15.9)

**Do**
1. App Store Connect → TestFlight → **Alpha** → add the build. On your phone open TestFlight and update. Use the app for a day.
2. Then **Beta** (external) → add the build. Because 1.0.0 is a new version number, Apple asks for **Beta App Review** again (usually under a day): confirm the Test Information is filled (feedback email `mason.omara@gmail.com`, privacy URL `https://betterrss.app/privacy`) and submit. **(wait)**

**Check:** the build shows **Testing** under Alpha, then **Approved** under Beta. Closes 15.9.

---

# Part 7. The Beta week and device checks (about 1 week)

### S33. Install on your phone and run the phone checks

**Do:** use the TestFlight build on your phone. Run each check from `docs/06-phase-3-plan.md` §21 (the table is the source of truth; below is only what needs your phone). Write failures in `docs/beta-notes.md` under **Friction**.

| Checks | Task | What to do |
|---|---|---|
| R1, R2 | 15.10 | Open 10 articles from 10 publishers; open a WSJ/NYT article twice |
| R3, R4, R5 | 15.10 | Aa sheet every control; kill and relaunch; sign in on the simulator with the same account (needs the simulator against production: set `staging.url` back to `''` first) |
| P1, P2 | 15.10 | Read, leave for an hour, come back; scroll into old items and back |
| H1 | 15.10 | Hard to find in production: ask me to set `health='failing'` on a feed with `supabase/admin/override.sql` style SQL, or skip if no feed is failing |
| T1, O1, Y1 | 15.10 | Make two tags; bookmark 3 articles then turn on Airplane Mode and open them; follow a YouTube channel |
| U1–U5 | 15.11 | Long-press a card; save and like (feel the tap); swipe back from the middle of the reader; delete and reinstall with Wi-Fi off for a second; fresh guest sees up to 3 inline Follow cards |
| X1, X2, X3 | 15.11 | Import an OPML from Feedly or NetNewsWire (50+ feeds); export and import it elsewhere; tap an `.opml` in Files |
| A1, A3–A7 | 15.12 | Apple sign-up then Delete account; email sign-up; email login merging a guest; kill the app mid-code; wrong/expired code; a beta account with a password |
| A2 | 15.13 | Turn on VoiceOver (Settings → Accessibility → VoiceOver); go through Feed, Reader, Aa sheet, Library, the sign-in screens |
| Look | 15.13 | Light, dark, and each of the Paper and Grey themes over every screen |

**Check:** each row passes, or I've merged a fix and you've retested it. Closes 4.8 (R2), 5.10 (R5), 6.12 (P2), 7.7 (O1), 9.8, 10.12, 11.10, 12.6 (also run Spike C rows 8–10 from `docs/spikes/C-guest-linking.md` if they're still open), 15.10–15.13.

### S34. Invite beta testers and watch for a week (plan 15.14)

**Do**
1. Keep the Beta group on the 1.0 build for **seven days** with real testers using it.
2. Each day: App Store Connect → TestFlight → **Crashes** and **Feedback**; `ENV_FILE=.env.production pnpm worker:status --days 1`; PostHog `$exception`.
3. Fix anything that breaks by telling me; I'll ship a new build (repeat S30 → S32).

**Check:** after 7 days App Store Connect shows crash-free sessions of at least 99.5 % on the Beta build. Closes 15.14 and milestone **M4**.

---

# Part 8. App Store Connect forms (do these while the Beta week runs)

Everything to paste is in `docs/app-store.md`.

### S35. App Privacy (plan 15.3)

**Do:** App Store Connect → Better RSS → **App Privacy** → **Get Started/Edit**. Enter the table in `docs/app-store.md` → **App Privacy**: Email Address, Name, User ID, Product Interaction, Crash Data, Other User Content; each linked to the user, **no tracking**. Publish.

**Check:** the page shows **Published** and the Privacy Policy URL `https://betterrss.app/privacy`. Closes 15.3.

### S36. Age rating (plan 15.4)

**Do:** App Information → **Age Rating → Edit**. Answer the questionnaire honestly. **Unrestricted Web Access: Yes.** Accept the rating Apple gives.

**Check:** a rating is shown. Closes 15.4.

### S37. The version 1.0 page (plan 15.5, 15.6, 15.7)

**Do**
1. **Distribution → iOS App → + Version → 1.0** (if the 1.0 page doesn't exist yet).
2. Paste from `docs/app-store.md`: promotional text, description, keywords, support URL `https://betterrss.app/contact`, marketing URL `https://betterrss.app`, copyright, category News (secondary Productivity).
3. **Screenshots (6.9")**: on the iPhone 17 Pro Max simulator (or a 6.9" phone) running a TestFlight/Release build against production with real feeds, light mode, take five: Feed (with "You left off here"), Reader with the Aa sheet open, Explore, a feed page, Library. In the simulator: Cmd+S saves a screenshot to the Desktop. Upload them.
4. **App Review Information → Notes**: paste the Review Notes from `docs/app-store.md`. Leave **Sign-in required** OFF and write in the demo-account field: "Not required: the app works without an account; sign up with Apple to test accounts."
5. **Version Release**: choose **Manually release this version**. **Phased Release for Automatic Updates**: **on**.

**Check:** the 1.0 page shows no red "missing" warnings except the build (attached at S38). Closes 15.5–15.7.

### S38. Privacy report (plan 15.2)

**Do:** Xcode → Product → Archive (or reuse an archive from S30: Window → Organizer → Archives) → right-click the archive → **Generate Privacy Report**. Open the PDF.

**Check:** it lists no "missing reason" entries. If it does, send me the list; I'll add them to `apps/mobile/ios/BetterRSS/PrivacyInfo.xcprivacy`, and you re-archive. Closes 15.2.

---

# Part 9. Review and release (after S23 and S34 are done)

### S39. Submit for App Review (plan 16.6)

**Do**
1. Version 1.0 page → **Build → +** → choose the build that passed the Beta week (the latest, crash-free one).
2. **Add for Review → Submit to App Review.**
3. Wait for the decision (usually 1–2 days). **(wait)** If Apple rejects it, open **Resolution Center**, read the message, and send it to me; I'll propose the fix or the reply. Resubmit.

**Check:** status goes **Waiting for Review → In Review → Pending Developer Release** (that's "approved, waiting for you to release"). Closes 16.6.

### S40. Pick the day and prepare (plan 16.7)

**Do**
1. Choose a release day you can watch for 48 hours (not before a weekend away).
2. That morning check: `https://betterrss.app`, `/privacy`, `/terms`, `/contact`, `/rss`, `/delete` all load; the `mason.omara@gmail.com` inbox works; `ENV_FILE=.env.production pnpm worker:status --days 1` is clean.

**Check:** all of those pass. Closes 16.7.

### S41. Release and watch (plan 16.8, 16.9)

**Do**
1. App Store Connect → the 1.0 page → **Release This Version**.
2. For the next 48 hours, three times a day: App Store Connect → **Analytics → Crashes**; PostHog `$exception` with `fatal = true` and `docs/launch.md`'s dashboard; `worker:status`; `supabase/admin/sites.sql` (worst hosts); `supabase/admin/guests.sql` against installs per day.
3. If crash-free drops under 99 %: App Store Connect → the version → **Phased Release → Pause**, then tell me what you see.

**Check:** the App Store page for Better RSS is live (search it on your phone), and at 48 hours crash-free is at least 99 %. Closes 16.8, 16.9. Log each day in the table in `docs/launch.md` (Closes 16.10).

### S42. Weekly checks and the rollout reaching 100 % (plan 16.11, 16.12)

**Do:** once a week: `supabase/admin/topics.sql`, `requested_domains`, `ENV_FILE=.env.production pnpm cost:report --days 7`, and the lowest-scoring extractions from `supabase/admin/sites.sql` (add a site rule for hosts that are consistently bad; examples are in that file). The phased release reaches 100 % on day 7 by itself.

**Check:** App Store Connect shows **100 %** of users. Closes 16.11, 16.12 and milestone **M5**.

---

# Part 10. The exit and wrap-up (14 days after 100 %)

### S43. Collect the numbers (plan 17.1–17.5)

**Do**
1. Day 14 after 100 %: App Store Connect → **Analytics → Crashes** → crash-free sessions for the window. Cross-check in PostHog: fatal `$exception` count ÷ sessions.
2. Get the month's invoice lines: Supabase (plan, compute, egress GB), Cloudflare (Workers AI neurons for the month; the dashboard's AI usage page), any other.
3. Run:
   ```
   ENV_FILE=.env.production pnpm cost:report --days 14 --plan 25 --compute <$> --egress-gb <GB> --neurons <monthly neurons> --other <$>
   ```
4. Paste the output and your inputs into `docs/cost.md` (the empty table at the bottom). Fill the "written down, not gated" rows in `docs/launch.md`: reader source mix, p95 extraction time (from `worker:status`), Aa usage, inline follow rate, OPML imports, installs.

**Check:** `docs/cost.md` contains `Per 1,000 feeds … $X / month` with every input listed; `docs/launch.md`'s **Exit numbers** table has no blank cells; crash-free is at least 99.5 %. Closes 17.1–17.5.

### S44. Close the phase (plan 17.6, Z.3, Z.6)

**Do**
1. Tell me "read the exit numbers". I'll write the results into the plan (§25), tick `§24`'s checklist, and verify the three exit conditions.
2. Tag the released commit (replace `<sha>` with the commit the released build came from; `git log` shows it):
   ```
   git tag v1.0.0 <sha>
   git tag phase-3 <sha>
   git push origin v1.0.0 phase-3
   ```
3. When no TestFlight/App Store build older than 1.0 is in use, tell me and I'll delete `supabase/templates/recovery.html` and its `config.toml` entry (Z.3).
4. Set a calendar reminder for **2027-05-15**: regenerate the Apple client secret in the Supabase dashboard (Authentication → Sign In / Providers → Apple). It expires about 2027-05-22.

**Check:** `git tag --list 'v1.0.0' 'phase-3'` prints both; `docs/06-phase-3-plan.md` has every box in its Todo list ticked (or moved to `docs/phase-4-carryover.md` with a note); milestone **M6**. Phase 3 is done; Phase 4 starts from `docs/phase-4-carryover.md`.

---

# Appendix A. If something goes wrong

| Symptom | What to do |
|---|---|
| `supabase db push` says a migration failed | Stop. Don't edit anything in the dashboard. Copy the error and the failing file name to me. |
| A function returns 404 | It isn't deployed to that project: re-run the `supabase functions deploy …` step with the right `--project-ref`. |
| The worker doesn't run on staging | `select * from vault.decrypted_secrets` must have `project_url` and `worker_key`, and the `WORKER_KEY` secret must equal `worker_key`. |
| Simulator shows a red error screen | Copy the first 10 lines; send them to me. |
| Simulator can't reach the backend | Check `config.ts`: the URL must start with `https://` and have no trailing slash. |
| A TestFlight build is stuck "Processing" over an hour | Wait; if over three hours, check your email for an App Store Connect issue notice. |
| Production shows a problem after S25–S26 | Don't roll the database back. Tell me what breaks; every migration is additive, so a code fix is usually enough. Pause the phased release if the App Store is already live. |
| You paste a secret by mistake | Rotate it: Supabase dashboard → API Keys (service key); `supabase secrets set …`; `wrangler secret put …`. Then tell me. |

# Appendix B. Step to plan-task map

| Steps | Plan tasks |
|---|---|
| S2 | P1 |
| S3–S6 | P3, P4, P5, P7, P8 |
| S7–S15 | 0.3, 0.4, 0.5, 0.6, 1.24 (staging), 3.3 (deploy), 3.8, 3.14 |
| S16–S21 | 3.5, 3.7, 4.8, 5.10, 6.12, 8.5, 9.8 (simulator), 10.12, 11.10 (simulator) |
| S22–S23 | P2, 14.1–14.6, M3 |
| S24–S28 | 16.1–16.5, 11.9 |
| S29–S32 | 13.4, 15.8, 15.9 |
| S33–S34 | 7.7, 9.8, 11.10, 12.6, 15.10–15.14, M4 |
| S35–S38 | 15.2–15.7 |
| S39–S42 | 16.6–16.12, M5 |
| S43–S44 | 17.1–17.6, Z.3, Z.6, M6 |
