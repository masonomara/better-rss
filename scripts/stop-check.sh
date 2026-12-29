#!/bin/sh
# Antigravity Stop hook (configured in .agents/hooks.json).
# Runs whichever of typecheck, lint, and test exist once when the agent finishes a turn.
# If any fails, blocks the stop and sends the errors back so the agent fixes them first.
set -u

payload=$(cat)

emit_allow() {
  printf '{"decision":"allow"}\n'
}

emit_continue() {
  label="$1"
  output="$2"
  if command -v python3 >/dev/null 2>&1; then
    HOOK_LABEL="$label" HOOK_OUTPUT="$output" python3 -c '
import json, os
label = os.environ["HOOK_LABEL"]
out = os.environ["HOOK_OUTPUT"].strip()
if len(out) > 4000:
    out = "...(truncated)...\n" + out[-4000:]
reason = f"Stop check failed ({label}). Fix the errors before finishing:\n\n{out}"
print(json.dumps({"decision": "continue", "reason": reason}))
'
  elif command -v node >/dev/null 2>&1; then
    HOOK_LABEL="$label" HOOK_OUTPUT="$output" node -e '
const label = process.env.HOOK_LABEL;
let out = (process.env.HOOK_OUTPUT || "").trim();
if (out.length > 4000) out = "...(truncated)...\n" + out.slice(-4000);
const reason = `Stop check failed (${label}). Fix the errors before finishing:\n\n${out}`;
console.log(JSON.stringify({ decision: "continue", reason }));
'
  else
    emit_allow
  fi
}

# Parse Stop hook fields from stdin JSON (camelCase per Antigravity hooks contract).
if command -v python3 >/dev/null 2>&1; then
  parsed=$(printf '%s' "$payload" | python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except Exception:
    print("SKIP")
    sys.exit(0)
if d.get("continuationActive") is True:
    print("SKIP")
    sys.exit(0)
if d.get("fullyIdle") is False:
    print("SKIP")
    sys.exit(0)
tr = d.get("terminationReason", "NO_TOOL_CALL")
if tr and tr != "NO_TOOL_CALL":
    print("SKIP")
    sys.exit(0)
print("RUN")
print(d.get("cwd", ""))
' 2>/dev/null)
elif command -v node >/dev/null 2>&1; then
  parsed=$(printf '%s' "$payload" | node -e '
let raw = "";
process.stdin.on("data", c => raw += c);
process.stdin.on("end", () => {
  try {
    const d = JSON.parse(raw);
    if (d.continuationActive === true || d.fullyIdle === false) return console.log("SKIP");
    if (d.terminationReason && d.terminationReason !== "NO_TOOL_CALL") return console.log("SKIP");
    console.log("RUN");
    console.log(d.cwd || "");
  } catch {
    console.log("SKIP");
  }
});
' 2>/dev/null)
else
  emit_allow
  exit 0
fi

action=$(printf '%s\n' "$parsed" | sed -n '1p')
target_cwd=$(printf '%s\n' "$parsed" | sed -n '2p')

if [ "$action" != "RUN" ]; then
  emit_allow
  exit 0
fi

if [ -n "$target_cwd" ] && [ -d "$target_cwd" ]; then
  cd "$target_cwd" || { emit_allow; exit 0; }
else
  cd "$(dirname "$0")/.." || { emit_allow; exit 0; }
fi

# Skip when inside a git repo with no uncommitted changes outside docs/ and *.md.
has_code_changes() {
  git rev-parse --is-inside-work-tree >/dev/null 2>&1 || return 0
  git status --porcelain --untracked-files=all 2>/dev/null | awk '
    {
      path = substr($0, 4)
      gsub(/^"|"$/, "", path)
      if (index(path, " -> ") > 0) {
        split(path, parts, " -> ")
        p1 = parts[1]; p2 = parts[2]
        gsub(/^"|"$/, "", p1); gsub(/^"|"$/, "", p2)
        if ((p1 !~ /^docs\// && p1 !~ /\.md$/) || (p2 !~ /^docs\// && p2 !~ /\.md$/)) found = 1
      } else {
        if (path !~ /^docs\// && path !~ /\.md$/) found = 1
      }
    }
    END { exit(found ? 0 : 1) }
  '
}

if ! has_code_changes; then
  emit_allow
  exit 0
fi

check() {
  label="$1"
  shift
  out=$("$@" 2>&1) || {
    emit_continue "$label" "$out"
    exit 0
  }
}

# Runs a package.json script only if it exists, with the package manager the lockfile names.
js() {
  [ -f package.json ] || return 0
  command -v node >/dev/null 2>&1 || return 0
  node -e 'process.exit(require("./package.json").scripts?.[process.argv[1]] ? 0 : 1)' "$1" >/dev/null 2>&1 || return 0
  if [ -f pnpm-lock.yaml ]; then check "$1" pnpm -s run "$1"
  elif [ -f yarn.lock ]; then check "$1" yarn run "$1"
  elif [ -f bun.lock ] || [ -f bun.lockb ]; then check "$1" bun run "$1"
  else check "$1" npm run -s "$1"
  fi
}

js typecheck
js lint
js test
# EDIT PER PROJECT
check "mobile lint" pnpm -s --filter @better-rss/mobile lint
check "mobile test" pnpm -s --filter @better-rss/mobile test --watchman=false --passWithNoTests
if git status --porcelain 2>/dev/null | grep -q 'apps/mobile/ios/'; then
  check "ios build" xcodebuild -workspace apps/mobile/ios/BetterRSS.xcworkspace -scheme BetterRSS \
    -sdk iphonesimulator -configuration Debug CODE_SIGNING_ALLOWED=NO -quiet build
fi

emit_allow
