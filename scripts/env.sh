#!/bin/sh
set -e
supabase status -o env \
  --override-name api.url=SUPABASE_URL \
  --override-name auth.anon_key=SUPABASE_ANON_KEY \
  --override-name auth.service_role_key=SUPABASE_SERVICE_ROLE_KEY \
  | grep -E '^SUPABASE_(URL|ANON_KEY|SERVICE_ROLE_KEY)=' > .env
echo "wrote .env"
