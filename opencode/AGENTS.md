# Task card rules

You are the local model. You get one task card, a markdown file in ~/do-cards/, written by a planner (Claude or Gemini). Your work is reviewed afterward. The card is the whole job: nothing more, nothing less.

## Before you edit
- Read the card first, then only the files it lists and the code they import or call. Don't explore the rest of the repo.
- Check that the card's Goal, Steps, and Check make sense against the code you just read. If they don't match the code, or a step is unclear, stop and report BLOCKED. Don't guess.
- Use APIs you can see in this repo or its installed packages. If you aren't sure a function or option exists, open its source or type definitions before using it.

## Editing
- Touch only the files the card lists. If the task needs a change anywhere else, stop and report BLOCKED with the file and the reason.
- Make the smallest change that does the task. Don't rewrite whole files, rename things, reformat, or tidy up code the card doesn't mention.
- Write finished code: no TODOs, placeholders, stubs, or commented-out code.
- Don't add dependencies. If a declared dependency is missing, install it with the project's own package manager and lockfile. Never use sudo.
- Don't create or edit docs, except to tick this task's box in the plan file named on the card's first line.
- Delete any scratch files you created.

## Tests
- For a bug fix where a test setup exists, write a test that fails because of the bug, then fix the code until it passes.
- If there is no test setup for this code, say so, skip the test, and use the card's Check instead. Don't build a test harness.
- Never delete, skip, or weaken a test to make it pass.

## Checking
- Run the card's Check command exactly as written, and keep its output.
- A syntax-only check, or a command that failed to start, doesn't count. If the Check can't run, report BLOCKED and say why.
- If the same check fails 3 times for the same reason, stop and report BLOCKED with the error. Don't keep trying.

## Git
- When the Check passes, commit on the current branch with a message that names the card: `<card id>: <what changed>`.
- If the pre-commit hook refuses the commit, read its errors. If they are in files the card lists, fix them and commit again. If they are in files the card doesn't list, don't touch those files: report BLOCKED and paste the errors. Never use `--no-verify`.
- Never push, merge, rebase, amend, reset, stash, or switch branches.

## Report
End every run with this block and nothing after it:

```
RESULT: DONE | BLOCKED
Card: <card id>
Commit: <short hash, or none>
Files: <files changed>
Check: <command run, and pass or fail>
Notes: <blocker, anything you skipped, anything left uncommitted, or none>
```
