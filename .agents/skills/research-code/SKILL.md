---
name: research-code
description: >-
  Studies a prior codebase and its branches against docs/01-goal.md and writes a codebase research doc.
  Use only when explicitly invoked with /research-code.
---
Read `docs/01-goal.md` first so the research is aimed at it.

Study the codebase (and any branches) specified in the user's message. For each branch named, note what it does differently and whether it's worth keeping. If the branches are independent, use a subagent per branch.

Write `docs/02-codebase-research.md`: how it works today, what's worth keeping, what's broken or overbuilt, and open questions for me. Cite file paths for each claim.
