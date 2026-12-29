# Launch 1.0.0: your to-do list

Everything left between now and Better RSS 1.0 in the App Store, as of 2026-12-08. Each box is something you do. Lines starting **Claude:** are the handoffs: tell me "S12 done" (with the check's output) and I do my part and tick the plan.

Full steps for each `S` item are in `07-phase-3-completion-guide.md`. Where that guide is out of date, this file wins.

## Where things stand

- The code is done: all of Phase 3 is merged to `master`, and typecheck and 877 tests pass. `master` is 4 commits ahead of `origin`.
- **Production is half-deployed.** The Phase 3 Edge Functions went out on Nov 28, but the nine Phase 3 migrations (`20261215000000`–`…08`) are not applied. Until they are, in-app reading, OPML import and YouTube durations fail on production. Feed fetching is fine.
- The staging project `bmlnnqdxvglfdieuywio` exists and `.env.staging` has its keys, but it's empty: no migrations, no functions. The app's `config.ts` doesn't point at it yet.
- Guide changes: S1 (push `phase-3`) and S29 step 1 (merge to `master`) are already done. S24 should list **nine** migration files, ending `20261215000008_phase3_books_panel.sql`, not eight.

## 0. Decide now

- [ ] **Did build `202611292227` reach testers?** App Store Connect → TestFlight → Builds. If it went to Alpha or Beta, those testers are running Phase 3 against a Phase 2 database. Either expire it, or treat steps 2–3 as urgent.
- [ ] **Push `master`:** `git push origin master`. Or tell me to do it.

## 1. Close Phase 2 (S2, S5)

- [ ] Fill in **Exit numbers** in `docs/beta-notes.md`, or write next to the table that you're waiving them and why.
- [ ] **Claude:** tag `phase-2` on the Phase 2 merge commit, once you say the numbers are in.
- [ ] **S5:** no TestFlight tester is on a pre-Phase 2 build. The first Phase 3 migration drops `favorites`, which breaks older builds.

## 2. Accounts and money (S3, S4, S6, S22)

Start the lawyer first; it's the longest wait.

- [ ] **S22:** book a media or internet lawyer for a fixed-fee app review. Send them `docs/legal.md` and links to `/privacy`, `/terms` and `/contact`. Done when a date is set.
- [ ] **S3:** upgrade production (`better-rss`) to Supabase **Pro** ($25/month). Done when Billing shows Pro and Backups lists a daily backup.
- [ ] **S4:** in Google Cloud, enable the YouTube Data API v3 and create an API key restricted to it. Done when the guide's `curl` prints `"duration"`. Keep the key in your password manager.
- [ ] **S6:** add the iPhone 17 Pro Max simulator in Xcode. Edit `docs/app-store.md` until the name, subtitle, keywords and description read the way you want.

## 3. Staging (S8–S15)

S7 is done: the project and `.env.staging` exist.

- [ ] **S8:** staging dashboard → Database → Extensions: enable `pg_cron`, `pg_net` and `pgmq`, and confirm `supabase_vault` is on.
- [ ] **Claude:** push every migration to staging (S9). I need the staging database password in your shell as `SUPABASE_DB_PASSWORD`, not pasted in chat.
- [ ] **S10:** run `openssl rand -hex 32`, then in staging's SQL Editor create the `project_url` and `worker_key` Vault secrets. Set `WORKER_KEY` and `YOUTUBE_API_KEY` with `supabase secrets set … --project-ref bmlnnqdxvglfdieuywio`.
- [ ] **S11:** deploy `better-rss-classify-staging` with wrangler, put a fresh `CLASSIFY_KEY` on it, set `CLASSIFY_URL` and `CLASSIFY_KEY` in staging's secrets, and fill those two lines in `.env.staging`.
- [ ] **Claude:** deploy the seven Edge Functions to staging (S12), seed and tag the catalog (S14), and run the access check (S15).
- [ ] **S13:** staging → Authentication: anonymous sign-ins ON, Confirm email ON, and paste the `email-change.html` and `magic-link.html` templates with the subject `Your Better RSS code`.
- [ ] **Claude:** put staging's URL and publishable key in `apps/mobile/src/lib/config.ts` (S16).

## 4. Test on the simulator against staging (S17–S21)

- [ ] **S17:** run the app on the iPhone 17 Pro simulator. It should open on a Feed of the starter feeds.
- [ ] **S18:** run checks R1–R4, P1–P2, H1, T1, U1, U5 and A3–A4 (the Pass text is in `06-phase-3-plan.md` §21). Write anything that fails or feels wrong under **My review** below.
- [ ] **S19:** follow `kurzgesagt`, wait 5 minutes, refresh. Video cards should show 16:9 thumbnails and durations.
- [ ] **S20:** import an OPML, then export it. You should see "Following N / Adding M more", and Save to Files should be offered.
- [ ] **S21:** tell me "Part 3 done". **Claude:** tick the plan and fix the failures.

## 5. Legal review (S23)

Runs alongside everything else. It blocks section 9 only.

- [ ] Have the meeting. Write each answer and action into `docs/legal.md`.
- [ ] **Claude:** apply the actions (cache window, robots rule, `/privacy` and `/terms` edits).
- [ ] If advised, register a DMCA agent at copyright.gov (about $6).
- [ ] Read `https://betterrss.app/privacy` on your phone after the edits deploy.

## 6. Deploy to production (S24–S28)

Only after sections 3–4 pass and S5 is clean.

- [ ] **S24:** create a backup now in the production dashboard. **Claude:** dry-run; it must list exactly the nine `20261215…` files.
- [ ] **Claude:** push the migrations, run the surface check, and redeploy the functions (S25–S26).
- [ ] **S27:** `supabase secrets set YOUTUBE_API_KEY=…` on production, and paste `magic-link.html` into production's Magic Link template. **Claude:** confirm the cron jobs run.
- [ ] **S28:** use the app on your phone for 24 hours and say "production is clean".

## 7. Build 1.0 and beta week (S30–S34)

- [ ] **S30:** `sh scripts/testflight.sh` on `master`, then `git restore apps/mobile/ios`. Write down the build number.
- [ ] **S31:** `posthog-cli sourcemap upload --directory .build-logs --release-name <build>`.
- [ ] **S32:** add the build to Alpha and use it for a day, then add it to Beta and submit for Beta App Review.
- [ ] **S33:** run the phone checks (R, P, H, T, O, Y, U, X, A1–A7), VoiceOver, and light, dark and every theme on every screen. Log problems under **My review**.
- [ ] **S34:** keep the Beta group on 1.0 for 7 days with crash-free sessions at 99.5 % or higher. Check Crashes, Feedback and `worker:status` daily.

## 8. App Store Connect forms (S35–S38)

Do these during the beta week. Everything to paste is in `docs/app-store.md`.

- [ ] **S35:** App Privacy table, no tracking, Published.
- [ ] **S36:** Age rating, with Unrestricted Web Access: Yes.
- [ ] **S37:** the 1.0 page: text, URLs, category, five 6.9" screenshots, Review Notes, manual release, phased release on.
- [ ] **S38:** Xcode Organizer → Generate Privacy Report. Send me any "missing reason" entries.

## 9. Release (S39–S42)

Needs sections 5 and 7 done.

- [ ] **S39:** attach the beta-week build and submit for App Review. Send me any rejection text.
- [ ] **S40:** pick a release day you can watch for 48 hours. That morning, check the website pages and the support inbox.
- [ ] **S41:** Release This Version. Run the checks three times a day for 48 hours. Pause the phased release if crash-free drops below 99 %.
- [ ] **S42:** weekly checks until the rollout reaches 100 %.

## 10. Wrap-up (S43–S44)

- [ ] **S43:** 14 days after 100 %: crash-free numbers, the month's invoice lines, `cost:report`, and the exit numbers in `docs/launch.md`.
- [ ] **S44:** say "read the exit numbers". Tag `v1.0.0` and `phase-3` on the released commit, and tell me when no pre-1.0 build is in use.
- [ ] Calendar reminder for **2027-05-15**: regenerate the Apple client secret, which expires around 2027-05-22.

---

## My review

UX and UI feedback from using the app on the simulator or your phone. Add one numbered item per problem: what you did, what you saw, and what you expected. Put screenshots in `docs/screenshots/1-0-0/` and name the file in the item. When the list is ready, run `/fix docs/09-launch-1-0-0.md` in a new session.

### Feed and cards

1. 12-8-26 - I dont like the bookmark flow, when i bookmark soemthing it shoudl be added to bookmarks autoamticlaly. the modal shoudl still pop up but shoudl be auto-added to bookmarks.
2. 12-8-26 - swap teh bookmark and eharts, hearts should go first. 
3. 12-8-26 - add a share button to that bottom row

### Reader and Aa sheet

1. 12-8-26 - soemthign is seriously wrong with the reaader, marginal revolution and ahcker news take forever and jsut never appear in-app, jsut indefintiate waiting and theres no easy way to go to teh webpage in case it takes to long to load. shoudl have the webpage view on the top right to toggle at all times

### Explore, search and feed pages

1.

### Library, collections and tags

1.

### Sign-in, account and profile

1.

### Look and feel (themes, dark mode, spacing, icons, motion)

1.

### Anything else

1.
