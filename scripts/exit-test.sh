#!/bin/sh
set -e
DB=postgresql://postgres:postgres@127.0.0.1:54322/postgres
supabase db reset >/dev/null

echo "── first pass"
while read -r url; do pnpm -s ingest "$url" || true; done < scripts/exit-urls.txt

echo "── second pass (expect 0 new everywhere)"
while read -r url; do pnpm -s ingest "$url" || true; done < scripts/exit-urls.txt | tee /tmp/second.txt
if grep -qE '^  [1-9][0-9]* new' /tmp/second.txt; then
  echo "FAIL: second pass inserted rows"
  exit 1
fi

echo "── invariants"
psql "$DB" -v ON_ERROR_STOP=1 -f scripts/exit-invariants.sql
psql "$DB" -At -c "select title || coalesce(' · ' || section, '') from public.feeds order by title"
echo "PASS"
