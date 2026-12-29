---
name: launch
description: >-
  Writes a version launch checklist in docs/, completes the agent's items, and lists exact steps for user items.
  Use only when explicitly invoked with /launch.
---
Prepare the launch doc for the version specified in the user's message.

Read `docs/01-goal.md` and the latest scope doc. Write a new launch doc in `docs/` for this version: everything between now and public launch, in order. Split it into what you can do here, and then do those, and what only I can do: accounts, payments, secrets, DNS, app store submissions, legal. For each of my items, give exact steps: where to go, what to click, what to paste, and how to confirm it worked. Mark anything that blocks later steps.

As part of what you can do here, confirm every migration is applied to production and every server function and worker is deployed. List any gap as a blocking item.
