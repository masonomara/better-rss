#!/bin/sh
# PostToolUse hook: run typecheck + lint after a code edit and show the result to the user.
cd "$CLAUDE_PROJECT_DIR" || exit 0

case "$(jq -r '.tool_input.file_path // empty')" in
  *.ts|*.tsx|*.js|*.jsx) ;;
  *) exit 0 ;;
esac

tc=$(pnpm typecheck 2>&1); tc_rc=$?
lint=$(pnpm --filter @better-rss/mobile lint 2>&1); lint_rc=$?

status() { [ "$1" -eq 0 ] && echo pass || echo FAIL; }
{
  echo "typecheck: $(status $tc_rc)"
  [ $tc_rc -ne 0 ] && echo "$tc" | tail -30
  echo "lint: $(status $lint_rc)"
  [ $lint_rc -ne 0 ] && echo "$lint" | tail -30
} | jq -Rs '{systemMessage: .}'
