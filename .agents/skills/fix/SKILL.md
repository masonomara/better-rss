---
name: fix
description: >-
  Fixes every item listed in a review or research doc, ticking and committing each item in order.
  Use only when explicitly invoked with /fix.
---
Fix the items listed in the review or research doc specified in the user's message. Screenshots for visual items are in `docs/screenshots/`.

First turn the list into a checklist: under each item, add the files it touches and the check that proves it (a test, the typecheck, or the affected screen). Then fix them in order. For each bug, write a failing test first where a test setup exists (see `GEMINI.md`, Tests). After each item, run its check, tick it, and commit. If an item conflicts with `01-goal.md` or with another item, add a question under it and carry on with the rest. Skip items already ticked, so a rerun picks up where the last one stopped.
