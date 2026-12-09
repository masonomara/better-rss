#!/bin/sh
# Stop hook: runs the project's typecheck, lint and tests once; on failure, blocks the stop and sends the errors back.
input=$(cat)
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active')" = "true" ] && exit 0

cd "$CLAUDE_PROJECT_DIR" || exit 0
out=$(mktemp)
fail=""
check() {
  name=$1; shift
  if ! "$@" > "$out" 2>&1; then
    fail="$fail
== $name failed: $*
$(tail -n 60 "$out")"
  fi
}
check typecheck pnpm -s typecheck
check lint pnpm -s --filter @better-rss/mobile lint
check test pnpm -s test
check mobile-test pnpm -s --filter @better-rss/mobile test
rm -f "$out"

[ -z "$fail" ] && exit 0
printf 'Checks failed. Fix these before handing back:%s\n' "$fail" >&2
exit 2
