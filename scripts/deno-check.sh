#!/bin/sh
set -e
for dir in supabase/functions/*/; do
  [ -f "${dir}index.ts" ] || continue
  deno check --config "${dir}deno.json" "${dir}index.ts"
done
deno check --config supabase/functions/worker-spike/deno.json scripts/deno/*.ts
