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
  # EDIT PER PROJECT: add checks outside package.json here, e.g.
  # python3 -m unittest discover -s measure/tests || return 1
  # if git diff --cached --name-only | grep -q '^apps/mobile/ios/'; then
  #   xcodebuild ... build > /dev/null 2>&1 || return 1
  # fi
}

run; status=$?
# If putting the unstaged changes back conflicts, they stay in a stash named pre-commit-check; `git stash list` finds it.
[ "$before" != "$after" ] && git stash pop -q
[ $status -ne 0 ] && echo "pre-commit: checks failed on the staged files; commit refused." >&2
exit $status
