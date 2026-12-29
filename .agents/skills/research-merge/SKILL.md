---
name: research-merge
description: >-
  Merges multiple research docs into docs/02-research.md with recommendations and conflicts.
  Use only when explicitly invoked with /research-merge.
---
Merge the research docs named in the user's message. If none are named, use every `docs/02-*-research.md` doc written since the latest scope doc (or since `01-goal.md`, if there is no scope doc).

Write `docs/02-research.md`. Structure it as:
1. Recommendation
2. Where the inputs agree
3. Where they conflict: each side, which you'd pick, and why
4. Facts and findings that appear in only one input
5. Decisions I need to make, each with what it blocks

Keep every source link and file:line reference. Don't drop a fact because only one input has it. Leave the input docs unchanged.
