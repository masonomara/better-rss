---
name: research-system
description: >-
  Studies one subsystem of the current codebase end to end and writes a subsystem research doc without editing code.
  Use only when explicitly invoked with /research-system.
---
Study the subsystem specified in the user's message in this codebase: how its data is created, stored, changed, and shown; every place in the code that touches it; and how it connects to the rest of the system.

Write `docs/02-<subsystem>-research.md`. Cover how it works, the edge cases it handles, the ones it doesn't, and anything that looks fragile, with file:line references. Don't change code.
