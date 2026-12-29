---
name: fix
description: >-
  Fixes every item listed in a review or research doc, ticking and committing each item in order.
  Use only when explicitly invoked with /fix.
---
Fix the items listed in the review or research doc specified in the user's message. Screenshots for visual items are in `docs/screenshots/`.

First turn the list into a checklist: under each item, add the files it touches and the check that proves it (a test, the typecheck, or the affected screen). Then fix them in order. For each bug, write a failing test first where a test setup exists. After each item, run its check, tick it, and commit. If an item conflicts with `01-goal.md` or with another item, add a question under it and carry on with the rest. Skip items already ticked, so a rerun picks up where the last one stopped.

## Tests
- When fixing a bug, first write a test that fails because of the bug, then fix the code until it passes. If no test setup exists for that code, say so. Move the logic into a tested package if that's natural; otherwise use the typecheck and the named screen as the check. Don't build a test harness unless asked.
- Never delete, skip, or weaken a test to make it pass. If a test looks wrong, say so and leave it alone.
