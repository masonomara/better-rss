---
name: build
description: >-
  Implements a plan doc or phase, ticking tasks and committing after each phase.
  Use only when explicitly invoked with /build.
---
Implement the plan doc (and optional phase) specified in the user's message. Tick each task in the plan doc when it's done and checked, and commit at the end of each phase. Keep working until everything in scope is done. Stop only when you can't continue without me, or before a risky step: migrations, deleting data, or anything that touches external services.
