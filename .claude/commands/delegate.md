---
description: Write a task card, hand it to the local model in the background, then review the result
---
Task: $ARGUMENTS

First run `sysctl -n iogpu.wired_limit_mb`. If it doesn't print 28672, stop and tell me: "GPU memory limit not set. Run `sudo sysctl iogpu.wired_limit_mb=28672`, restart oMLX, then rerun /delegate." Don't run sudo yourself.

Read the task and the code it touches. Write a task card to ~/do-cards/<short-id>.md using docs/templates/task-card.md: at most 3 files, and a Check that is an exact command or a named screen. Put "Don't push" under Out of scope. If the cause may depend on stored or deployed state, name the evidence that would confirm it before any edit. If the task can't fit one card, say so and stop.

Then run in the background, from this worktree:
OPENCODE_DISABLE_CLAUDE_CODE_PROMPT=1 opencode run --model omlx/qwen35-think --auto "Do the task in ~/do-cards/<short-id>.md." > ~/do-logs/<short-id>.log 2>&1

When it finishes, find the RESULT block in the log (OpenCode prints the diff after it), then review the new commits and diff against the card. Report the commit, files changed, whether it matches the card, and any blocker. Don't edit code yourself.
