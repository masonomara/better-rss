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

## Shortcuts

- **Small change (1–2 files, <1 hr):** Branch → Zed `Plan` mode (or `/plan`) → approve & build → merge.
- **Bug with known symptom:** Branch → `/research-bug <symptom>` → delete doubts → `/fix` in a new thread → merge.
- **Independent features:** Create a git worktree and branch per feature, run stages 4–7, merge one at a time.
- **Threads:** Start a fresh Antigravity thread for every command except `/notes` and `/concise`.

## Skills (slash commands)

Defined in `.agents/skills/<name>/SKILL.md` (Agent Skills open standard) and invoked as `/<name>` in Zed's Antigravity panel.

| Skill | What it does | Writes | Model · thinking |
| --- | --- | --- | --- |
| `/frame-code` | Drafts the goal from an existing codebase | `01-goal.md` | Neon · medium |
| `/frame-audit` | Audits and tightens a goal you wrote | edits `01-goal.md` | Neon · medium |
| `/research-goal` | Researches what it takes to build the goal | `02-research.md` or `02-<topic>-research.md` | Neon · high |
| `/research-code <repo, branches>` | Studies a prior codebase | `02-codebase-research.md` | Neon · high |
| `/research-market` | Researches competitors and alternatives, with sources | `02-competitors-research.md` | Neon · high |
| `/research-system <subsystem>` | Studies one part of this codebase | `02-<subsystem>-research.md` | Neon · high |
| `/research-bug <symptom>` | Hunts the causes of a bug | `02-<bug>-research.md` | Neon · extra |
| `/research-merge [files]` | Merges several research files into one | `02-research.md` | Neon · high |
| `/scope` | Proposes phases, features, and the release line | `03-scope.md` (or `NN-scope.md`) | Neon · medium |
| `/plan-feature <feature>` | Writes an implementation plan with a checklist | `NN-<feature>-plan.md` | Neon · high |
| `/notes <file>` | Addresses every NOTE: in a doc | edits that file | same thread |
| `/build <plan file> [phase]` | Implements a plan, ticking and committing as it goes | code, ticks the plan | Neon · medium (or Orchestrator) |
| `/diff-review <feature>` | Reviews the branch diff against the plan | `NN-<feature>-review.md` | Neon · medium |
| `/refine <folder>` | Simplifies code without changing behavior | code | Neon · medium |
| `/fix <file>` | Fixes every item listed in a review or research file | code, ticks the file | Neon · medium |
| `/security` | Audits the codebase for security issues | `NN-security-review.md` | Neon · high |
| `/launch <version>` | Lists every step to launch, and does the agent's share | `NN-launch-<version>.md` | Neon · medium |
| `/concise <file>` | Cuts needless words from a doc | edits that file | same thread |
