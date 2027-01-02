#!/bin/sh
# `pnpm dev`: the local Supabase stack with a small catalog the scheduled worker keeps fresh. Safe to rerun; it
# keeps local data. `pnpm db:reset` wipes it first. See "Set up" in README.md.
set -eu
cd "$(dirname "$0")/../.."

# Cron calls the worker with the local worker_key from supabase/seed.sql; the worker checks it against WORKER_KEY.
env_file=supabase/functions/.env
if [ ! -f "$env_file" ]; then
  # TOPICS=off skips topic tagging, which needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN; set those and
  # delete the line to tag feeds locally.
  printf 'WORKER_KEY=local-worker-key\nTOPICS=off\n' >"$env_file"
  echo "Created $env_file"
  # The functions read it at startup, so a stack that is already running has to restart. Data is kept.
  if supabase status >/dev/null 2>&1; then supabase stop; fi
elif ! grep -q '^WORKER_KEY=' "$env_file"; then
  echo "$env_file has no WORKER_KEY. Add WORKER_KEY=local-worker-key so cron can call the worker." >&2
  exit 1
fi

# The first start applies every migration and supabase/seed.sql.
supabase status >/dev/null 2>&1 || supabase start

eval "$(supabase status -o env 2>/dev/null)"
# --explore lists the seed feeds in Explore, so search finds them; a fresh stack has no followers to earn that.
SUPABASE_URL=$API_URL SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY \
  node packages/feeds/scripts/seed-catalog.ts supabase/seed-feeds.opml --explore

cat <<DONE

Local stack ready. The worker refreshes the starter feeds every minute.
  Studio   $STUDIO_URL
  Mailpit  $MAILPIT_URL  (email sign-in codes)
  API      $API_URL
Debug builds of the app use this stack:  pnpm --filter @better-rss/mobile start, then ios
DONE
