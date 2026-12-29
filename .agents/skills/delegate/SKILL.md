---
name: delegate
description: >-
  Writes a task card, hands it to the local model in the background via OpenCode, and reviews the result.
  Use only when explicitly invoked with /delegate.
---
Delegate the task specified in the user's message.

First run `./scripts/local-model.sh`. It starts the local model if it isn't already running, which takes up to a minute. If it exits with an error, stop and show me its output.

Read the task and the code it touches. Write one task card, for one change that gets one commit, to `~/do-cards/<short-id>.md` using `docs/templates/task-card.md`: list every file it may touch, including the test files and any new file. At most 3 files of real change, not counting their tests or the plan tick, or up to 6 when every one gets the same mechanical edit (an import path, a renamed call) and the Check is the typecheck. Keep it to about 100 changed lines outside tests. Give it a Check that is an exact command or a named screen. Put "Don't push" under Out of scope. If the cause may depend on stored or deployed state, name the evidence that would confirm it before any edit. If the task can't fit one card, say so and stop.

Then run in the background, from this worktree:
```sh
OPENCODE_DISABLE_CLAUDE_CODE_PROMPT=1 opencode run --model llamacpp/minicpm5 --auto "Do the task in ~/do-cards/<short-id>.md." > ~/do-logs/<short-id>.log 2>&1
```

When it finishes, find the RESULT block in the log (OpenCode prints the diff after it), then review the new commits and diff against the card. Report the commit, files changed, whether it matches the card, and any blocker. If the model wrote no test where the card's code has a test setup, or didn't tick the plan, say so. Don't edit code yourself. Leave the local model running for the next card; `./scripts/local-model.sh stop` frees its memory.
