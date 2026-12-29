---
name: plan-feature
description: >-
  Writes a numbered feature implementation plan with task cards in docs/.
  Use only when explicitly invoked with /plan-feature.
---
Write an implementation plan for the feature specified in the user's message.

Read `docs/01-goal.md` and the latest scope doc first. Then read the source files involved, including ones this request doesn't name: callers, tests, schema, config. Base every step on code you've read, and cite file paths.

Write a new plan doc in `docs/` with the feature as its topic. Include: the approach and why, alternatives you rejected, files to change, code snippets for the non-obvious parts, how we'll verify it (copy the relevant Success State checks from `01-goal.md`, plus tests and commands), and risks. If the feature has UI, follow Experience Principles in `01-goal.md`. End with a checklist of phases, and each task as a task card in the format of `docs/templates/task-card.md`, with at most 3 files of real change (their tests and the plan tick don't count; up to 6 for the same mechanical edit in each) and about 100 changed lines outside tests, so any task can be handed to `/delegate`. Order the cards expand-then-contract: every card must leave the whole repo passing its typecheck and tests. Add new things beside old ones, move callers over a few files per card, and remove the old ones last. Don't implement yet.
