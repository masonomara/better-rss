# 03: What only you can do to finish Phase 0

Do the steps in order. Each one ends with **Tell me** (what to give me) and **Why** (what it unblocks). Never paste secrets into chat. Where a step says "put it in `.env`", edit the file `/Users/masonomara/Documents/better-rss/.env`; it is git-ignored and I can read it from disk.

Time estimate: about 2 to 3 hours of work, plus Apple's account approval if you don't have a paid account yet (can take a day or two).

---

## Step 1. Docker and psql (unblocks local Supabase, the database tests on real Postgres, generated types)

1. Go to https://www.docker.com/products/docker-desktop and install Docker Desktop for Mac (Apple silicon).
2. Open Docker Desktop. Wait until the whale icon in the menu bar says it is running.
3. In Terminal, check: `docker info` prints a lot of text and no error.
4. Install psql. If you have Homebrew: `brew install libpq && brew link --force libpq`. If `brew` says command not found, install Homebrew first from https://brew.sh and follow its on-screen "Next steps".
5. Check: `psql --version` prints a version.
6. In Terminal:
   ```
   cd /Users/masonomara/Documents/better-rss
   pnpm install
   pnpm env:setup
   ```
   The first `pnpm env:setup` downloads images and takes several minutes. It ends with `wrote .env`.

**Tell me:** "Docker is running" (or the error text if a command fails).
**Why:** tasks P1, 1.7, 2.7, 2.10, 2.14, 2.15, 2.16, 5.6, A.1. I will then regenerate the migration and types with the Supabase CLI, run the real REST checks, and run `pnpm exit-test:supabase`.

---

## Step 2. GitHub repo (task P2)

1. Go to https://github.com/new. Name: `better-rss`. Choose **Private** (the fixtures contain publishers' content). Do not add a README, .gitignore or license. Click Create.
2. GitHub shows a URL like `https://github.com/YOURNAME/better-rss.git`. In Terminal:
   ```
   cd /Users/masonomara/Documents/better-rss
   git remote add origin https://github.com/YOURNAME/better-rss.git
   git push -u origin HEAD --tags
   ```
3. Open the repo's **Actions** tab. The `ci` workflow should be running.

**Tell me:** the result of the first CI run (green or red, and which job failed if red).
**Why:** tasks 1.1, 1.12, Z.6. The `database` job will probably fail on the first run because `database.types.ts` was written by hand; that is expected. If you did Step 1, run `pnpm db:types` first and commit the result, and it should pass.

---

## Step 3. Hosted Supabase project (task P3, unblocks spikes A, B and C)

1. Go to https://supabase.com/dashboard and sign in. Click **New project**.
2. Name it `better-rss-dev`. Choose a region near you. **Save the database password** in a password manager.
3. Wait for it to finish creating.
4. Write down the plan (Free or Pro). Free has a 150 s Edge Function wall-clock limit; Pro has 400 s. It matters for spike A.
5. Open **Project Settings, then Data API / API Keys** and note:
   - the **Project URL** (`https://xxxx.supabase.co`),
   - the **anon / publishable** key,
   - the **service_role / secret** key (treat it like a password).
6. Open **Authentication, then Sign In / Providers** and turn on:
   - **Allow anonymous sign-ins**
   - **Allow manual linking** (it may be under "User Signups" or the Auth settings page; search the page for "manual linking")
7. In Terminal:
   ```
   supabase login
   cd /Users/masonomara/Documents/better-rss
   supabase link --project-ref xxxx
   ```
   (`xxxx` is the part of the URL before `.supabase.co`.) It asks for the database password from step 2.
8. Put the dev project's values in a **second** file so your local `.env` is not overwritten. Create `.env.hosted` with:
   ```
   SUPABASE_URL=https://xxxx.supabase.co
   SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   ```
   (`.env.hosted` is not git-ignored yet. I will add it to `.gitignore` as my first action; until then do not commit it.)

**Tell me:** "Hosted project is linked" and whether it is Free or Pro. Do not paste the keys.
**Why:** tasks P3, A.2 to A.7, B.5, C.2, C.4, C.7 to C.11. I will push the migrations (`supabase db push`), deploy the three functions, seed the queue with the stress feeds, run the benchmark matrix, and fill in `docs/spikes/A-worker-runtime.md`.

---

## Step 4. Apple Developer (task P4, needed for Apple sign-in and token revocation)

You need a paid Apple Developer Program account ($99 a year). If you do not have one, enroll at https://developer.apple.com/programs/enroll and wait for approval, then continue.

1. Go to https://developer.apple.com/account and open **Certificates, Identifiers & Profiles**.
2. **Identifiers, then +, then App IDs, then App.** Description: `Better RSS`. Bundle ID (Explicit): `com.masonomara.betterrss`. Under Capabilities tick **Sign in with Apple**. Continue, then Register.
3. **Keys, then +.** Name: `Better RSS Sign in with Apple`. Tick **Sign in with Apple**, click Configure, choose the `com.masonomara.betterrss` App ID, Save, Continue, Register.
4. Click **Download** on the key. **You can only download it once.** Save the `.p8` file somewhere safe (not in the repo).
5. Write down the **Key ID** (shown on the key page) and your **Team ID** (top right of the account page, or Membership details).
6. Back in the Supabase dashboard, **Authentication, then Sign In / Providers, then Apple**: enable it and set **Client IDs** to `com.masonomara.betterrss`. Leave the secret blank (native sign-in does not need it). Save.
7. Set the function secrets (run from the repo folder; adjust the path to your `.p8`):
   ```
   supabase secrets set APPLE_TEAM_ID=YOURTEAMID APPLE_KEY_ID=YOURKEYID APPLE_CLIENT_ID=com.masonomara.betterrss
   supabase secrets set APPLE_PRIVATE_KEY="$(cat /path/to/AuthKey_XXXX.p8)"
   ```

**Tell me:** "Apple is configured". Do not send the `.p8` contents.
**Why:** tasks P4, C.7, C.8, C.10. Without it I cannot test Apple linking or prove token revocation.

---

## Step 5. Google Cloud (task P5)

1. Go to https://console.cloud.google.com. Create a project named `better-rss`.
2. Open **APIs & Services, then OAuth consent screen** (now called Google Auth Platform). Set it up: app name `Better RSS`, your email as support and developer contact, user type **External**. Add yourself as a test user.
3. **Credentials, then Create credentials, then OAuth client ID.**
   - Type **iOS**, name `Better RSS iOS`, Bundle ID `com.masonomara.betterrss`. Create. Note the **Client ID** (ends in `.apps.googleusercontent.com`).
   - Create another, type **Web application**, name `Better RSS Web`. Create. Note the **Client ID** and **Client secret**.
4. In Supabase, **Authentication, then Sign In / Providers, then Google**: enable it. Client IDs: the Web client ID, a comma, then the iOS client ID (no space). Client Secret: the Web client's secret. Turn on **Skip nonce checks**. Save.
5. Put the two client IDs in `/Users/masonomara/Documents/better-rss/.env.hosted`:
   ```
   GOOGLE_WEB_CLIENT_ID=...
   GOOGLE_IOS_CLIENT_ID=...
   ```

**Tell me:** "Google is configured".
**Why:** tasks P5, C.7, C.8. I will add the reversed-client-ID URL scheme and `GIDClientID` to the iOS project and fill `apps/mobile/src/lib/config.ts`.

---

## Step 6. A physical iPhone (spike C needs one)

1. Plug the iPhone into the Mac. Unlock it and tap **Trust**.
2. On the iPhone: **Settings, then Privacy & Security, then Developer Mode**, turn it on and restart when asked.
3. Open Xcode, then **Settings, then Accounts**, and add your Apple ID.
4. Open `apps/mobile/ios/BetterRSS.xcworkspace` in Xcode. Click the **BetterRSS** project, then the **BetterRSS** target, then **Signing & Capabilities**. Choose your **Team**. Leave the bundle ID as `com.masonomara.betterrss`. You should see "Sign in with Apple" listed under capabilities.
5. Choose your iPhone at the top, press Run. The first run asks you to trust the developer on the phone: **Settings, then General, then VPN & Device Management**.

**Tell me:** "The app runs on my iPhone" (or the Xcode error).
**Why:** tasks C.1, C.7 to C.11. Apple and Google native sign-in do not work in the simulator.

---

## Step 7. Your V1 feed list (task P6)

1. Open Cureader's Supabase project, then **SQL Editor**.
2. Run `select url from feeds;` (if the table or column has another name, tell me and I'll adjust). 
3. Click **Download CSV**.
4. Save it as `/Users/masonomara/Documents/better-rss/packages/core/fixtures/v1-feeds.csv`.

**Tell me:** "V1 list saved".
**Why:** task P6, 4.1, 4.2. I will turn it into `feeds.txt`, re-snapshot, and review the new goldens. It replaces my stand-in list.

---

## Step 8. Bot contact page (task P7)

Every fetch sends `BetterRSS/0.1 (+https://betterrss.com/bot)`. Publishers look that URL up.

1. Create a page at that address saying who runs it, what it does (fetches RSS feeds on behalf of readers), that it respects `robots.txt`-style requests, and a contact email.
2. If you do not own `betterrss.com` yet, pick any URL you control and tell me.

**Tell me:** the final URL (or "keep the placeholder").
**Why:** task P7. I will change `USER_AGENT` in `packages/server/src/safe-fetch.ts` if it differs.

---

## Step 9. Two decisions

Answer these in chat when you can; I proceeded with the defaults.

1. **D2 (`sort_at`):** items published in the last 48 hours sort by arrival time. Keep, or switch to your original formula (set `BACKFILL_WINDOW_MS = 0`)?
2. **D3 (feed titles):** split into publication plus section (e.g. "NYT" and "Top Stories"). Keep?

---

## Order of operations once you finish

Send me the "Tell me" messages from Steps 1 to 8. Then I will, in this order:

1. Regenerate the migration and `database.types.ts` with the CLI, run the REST surface checks, and run `pnpm exit-test:supabase`. (Needs Step 1.)
2. Push migrations, deploy the three functions and run spike A's benchmark matrix. (Step 3.)
3. Run extraction on Edge and finalize spike B. (Step 3.)
4. Fill in the iOS config and walk you through the ten spike C scenarios on your phone, reading the result log with you. (Steps 3 to 6.)
5. Finalize the worker and link-vs-merge decisions in `00-goal.md`, tick the remaining boxes in `02-phase-0-plan.md` and tag the commit.

If a command fails, paste the error text (not screenshots of secrets) and I'll fix it.
