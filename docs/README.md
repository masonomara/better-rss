# docs

Planning docs for this project, numbered in the order they were written. Read them in order to see how the project got here.

## Naming

- `01-goal.md` is the goal.
- All research docs always use `02-` (`02-<topic>-research.md`, merged as `02-research.md`), even when you run several different research commands.
- Scope starts at `03-scope.md`, and every subsequent non-research doc takes the next unused two-digit number: `NN-<topic>-<type>.md` (types: `scope`, `plan`, `review`). Launch docs are `NN-launch-<version>.md`, with dashes for dots.
- Numbers only go up. Never renumber or delete a doc.
- When two docs of the same type disagree, the higher number wins (for research, `02-research.md` supersedes individual `02-<topic>-research.md` files).
- `templates/` holds templates. `screenshots/<feature>/` holds screenshots for review files.

## Workflow

1. Frame: write the goal.
2. Research: one or more research files, merged if there are several.
3. Scope: phases, features, and the release line.
4. Plan: one plan per feature, annotated with NOTE: until clean.
5. Build: implement the plan, then review the diff.
6. Refine: simplify without changing behavior.
7. Review: add your own fixes to the review file, then fix them.
8. Launch: security review, fixes, then the launch checklist.

## Skills (slash commands)

Defined in `.agents/skills/<name>/SKILL.md` (Agent Skills open standard) and invoked as `/<name>` in Zed's Antigravity panel.

| Skill | What it does | Writes |
| --- | --- | --- |
| `/frame-code` | Drafts the goal from an existing codebase | `01-goal.md` |
| `/frame-audit` | Audits and tightens a goal you wrote | edits `01-goal.md` |
| `/research-goal` | Researches what it takes to build the goal | `02-research.md` or `02-<topic>-research.md` |
| `/research-code <repo, branches>` | Studies a prior codebase | `02-codebase-research.md` |
| `/research-market` | Researches competitors and alternatives, with sources | `02-competitors-research.md` |
| `/research-system <subsystem>` | Studies one part of this codebase | `02-<subsystem>-research.md` |
| `/research-bug <symptom>` | Hunts the causes of a bug | `02-<bug>-research.md` |
| `/research-merge [files]` | Merges several research files into one | `02-research.md` |
| `/scope` | Proposes phases, features, and the release line | `03-scope.md` (or `NN-scope.md`) |
| `/plan-feature <feature>` | Writes an implementation plan with a checklist | `NN-<feature>-plan.md` |
| `/notes <file>` | Addresses every NOTE: in a doc | edits that file |
| `/build <plan file> [phase]` | Implements a plan, ticking and committing as it goes | code, ticks the plan |
| `/diff-review <feature>` | Reviews the branch diff against the plan | `NN-<feature>-review.md` |
| `/refine <folder>` | Simplifies code without changing behavior | code |
| `/fix <file>` | Fixes every item listed in a review or research file | code, ticks the file |
| `/security` | Audits the codebase for security issues | `NN-security-review.md` |
| `/launch <version>` | Lists every step to launch, and does the agent's share | `NN-launch-<version>.md` |
| `/concise <file>` | Cuts needless words from a doc | edits that file |
| `/delegate <task>` | Writes a task card, hands it to the local model, reviews the result | `~/do-cards/<id>.md`, code via the local model |
