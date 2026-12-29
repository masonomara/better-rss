#!/bin/sh
# Checks exactly what is staged. Install: ln -sf ../../scripts/pre-commit.sh .git/hooks/pre-commit
# Test without committing: ./scripts/pre-commit.sh; echo "exit: $?"
before=$(git rev-parse -q --verify refs/stash)
git stash push --keep-index --include-untracked -q -m pre-commit-check
after=$(git rev-parse -q --verify refs/stash)

# Runs a package.json script only if it exists, with the package manager the lockfile names.
js() {
  [ -f package.json ] || return 0
  node -e 'process.exit(require("./package.json").scripts?.[process.argv[1]] ? 0 : 1)' "$1" || return 0
  if [ -f pnpm-lock.yaml ]; then pnpm -s run "$1"
  elif [ -f yarn.lock ]; then yarn run "$1"
  elif [ -f bun.lock ] || [ -f bun.lockb ]; then bun run "$1"
  else npm run -s "$1"
  fi
}

run() {
  js typecheck || return 1
  js test || return 1
  # EDIT PER PROJECT
  pnpm -s --filter @better-rss/mobile test --watchman=false --passWithNoTests || return 1
  if git diff --cached --name-only | grep -q '^apps/mobile/ios/'; then
    echo "pre-commit: native files changed, compiling iOS..." >&2
    log=$(mktemp)
    if ! xcodebuild -workspace apps/mobile/ios/BetterRSS.xcworkspace -scheme BetterRSS \
         -sdk iphonesimulator -configuration Debug CODE_SIGNING_ALLOWED=NO -quiet build > "$log" 2>&1; then
      grep -E "error:" "$log" >&2; rm -f "$log"; return 1
    fi
    rm -f "$log"
  fi
}

run; status=$?
# If putting the unstaged changes back conflicts, they stay in a stash named pre-commit-check; `git stash list` finds it.
[ "$before" != "$after" ] && git stash pop -q
[ $status -ne 0 ] && echo "pre-commit: checks failed on the staged files; commit refused." >&2
exit $status
