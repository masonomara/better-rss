# How to Run the Claude Code Build Process

Dec 8, 2026 · @Mason O'Mara

Set up each Mac once and each project once, then run the eight stages in order. The files in this repo are the source of truth: copy them, don't retype them.

## Quick reference

| Stage | Run | Model · effort | You end with | Gate |
| --- | --- | --- | --- | --- |
| 1. Frame | `/frame-code` or `/frame-audit` | Opus · medium | `01-goal.md` | Every open question answered |
| 2. Research | `/research-goal`, `-code`, `-market`, `-system`, `-bug`; then `/research-merge` if there are several | Opus · high (`/research-bug`: xhigh) | `NN-research.md` | Your notes resolved |
| 3. Scope | `/scope` | Opus · medium | `NN-scope.md` | Features ticked, release line agreed |
| 4. Plan | `/plan`, then `/notes` until clean | Opus · high | `NN-<feature>-plan.md` | No `NOTE:` left |
| 5. Build | `/build` (or `/delegate` per task card), then `/diff-review` | Opus · medium | code, ticked plan, `NN-<feature>-review.md` | Boxes ticked, checks pass |
| 6. Refine | `/refine` | Opus · medium | a diff with no behavior change | Tests pass |
| 7. Review | `/fix` (or `/delegate` per item) | Opus · medium | ticked review file | Every item ticked |
| 8. Launch | `/security`, then `/fix`, then `/launch` | Opus · high for `/security`; medium after | `NN-launch-X-Y-Z.md` | Your items confirmed |

Stages 4–7 repeat for each feature above the release line.

## Models, effort, and sessions

**Models.** Opus runs every stage by default. Switch to Sonnet (`/model`) only for mechanical work where the plan already makes every decision: a build phase sized S, or a short `/fix` list of small, local items. The local model never runs a stage. It only carries out a single task card that Claude hands it with `/delegate`, on the personal Mac. The Claude session that runs `/delegate` uses that stage's model.

**Effort.** Use the level in the table (`/effort`). If a stage is slow or expensive, lower it one level before you change the prompt. If answers miss detail on a hard problem, raise it one level, or switch from Sonnet to Opus.

**Sessions.** Start a new session before every command that writes a new doc or changes code from one. That is every command except `/notes` and `/concise`. `/clear` and a new terminal window both work. After `/clear`, check `/model` and `/effort`.

Stay in the same session only to follow up on what that session just made: `/notes` and `/concise` on its doc, or a nudge to keep going. Commands read what they need from `docs/`, so old chat adds cost and noise. A review also needs a session that didn't write the code.

A new session for each of these:
- each research command, and then `/research-merge`
- each `/plan`, and each `/build` run (one phase per session when a plan has more than two phases)
- `/diff-review`, `/refine` (one folder per run), each `/fix` run, `/security`, and `/launch`

**Commits.** Claude commits code once its checks pass. You commit docs: `git add docs && git commit -m "<file name>"`.

## File naming

Every doc is `NN-<topic>-<type>.md`, where NN is the next unused two-digit number in `docs/`. The full rules are in `docs/README.md`, and Claude follows them through CLAUDE.md. For a doc you make by hand, run `ls docs` and take the next number.

```text
docs/
  01-goal.md
  02-codebase-research.md
  03-competitors-research.md
  04-research.md                  merged from 02 and 03
  05-scope.md
  06-notifications-plan.md
  07-notifications-review.md
  08-security-review.md
  09-launch-0-1-0.md
```

## Machine setup (once per Mac)

You need this only for `/delegate`. Personal Mac only: the work Mac waits on the Gemini decision.

- [ ] **oMLX** with only the 35B loaded, at a 131k context window.
- [ ] **OpenCode 2.4.4**, from the v2 install script: `curl -fsSL https://opencode.ai/v2/install | bash -s -- --version 2.4.4`. Don't use Homebrew; it installs 1.x, which has a different config format.
- [ ] **The task card rules:** `mkdir -p ~/.config/opencode && cp opencode/AGENTS.md ~/.config/opencode/AGENTS.md` from this repo. OpenCode loads it on every run.
- [ ] **Card and log folders:** `mkdir -p ~/do-cards ~/do-logs`
- [ ] **GPU memory, after every restart.** Before you start oMLX, run `sudo sysctl iogpu.wired_limit_mb=28672`. On a 32 GB Mac this lets the GPU use 28 GB and leaves macOS about 4 GB, which the 35B at 131k context needs. macOS resets it to its default on every restart, and it isn't set to apply automatically, so you run it yourself. To check it, run `sysctl iogpu.wired_limit_mb`, which should print `28672`. `/delegate` runs this check and stops if the value is wrong.

## Project setup (once per project)

About 10 minutes.

- [ ] **Copy the files.** From the project root:
  ```sh
  git clone --depth 1 https://github.com/masonomara/claude-setup ~/Documents/claude-setup
  cp -Rn ~/Documents/claude-setup/{.claude,docs,scripts,CLAUDE.md,AGENTS.md} .
  mkdir -p docs/screenshots
  ```
  `-n` keeps any file the project already has. Merge those by hand.
- [ ] **Fill in AGENTS.md.** Replace each `<...>` with this project's stack, commands, and layout. The local model reads it on every `/delegate`. As long as the file exists, OpenCode also skips CLAUDE.md, whose rules are written for Claude.
- [ ] **Add the check hook.** Paste into Claude Code: `Add a Stop hook to .claude/settings.json that runs whichever of this project's typecheck, lint and test scripts exist once each time you finish responding. If any fails, block the stop and send the errors back to you so you fix them before handing back to me. Use stop_hook_active so it can't loop forever.` To test it, ask Claude to introduce one type error and then stop.
- [ ] **Install the pre-commit gate.** `ln -sf ../../scripts/pre-commit.sh .git/hooks/pre-commit`. It runs the project's `typecheck` and `test` scripts, if they exist, on exactly what is staged, using whichever package manager the lockfile names. It refuses the commit if any check fails. Add checks that live outside package.json (Python tests, a native build) under `EDIT PER PROJECT`. Then test it: `./scripts/pre-commit.sh; echo "exit: $?"` should end with `exit: 0`.
- [ ] **Confirm the commands load.** In a new session, type `/`. All 19 commands should appear.
- [ ] **Commit.** `git add -A && git commit -m "Set up Claude workflow"`
- [ ] **Test `/delegate`** (personal Mac). Run `git checkout -b delegate-test`, then in Claude Code `/delegate Rename one unclear local variable in <file> and run the typecheck`. When Claude reports back, run `grep -A6 RESULT ~/do-logs/<card-id>.log`. You should see `RESULT: DONE` and a commit hash. (Use `grep`, not `tail`: OpenCode prints the diff after the result.) Clean up with `git checkout - && git branch -D delegate-test`.

If a command or hook misbehaves, ask Claude Code how your version handles it. These features change between releases.

## Update a project set up with an older version

Pull your copy of this repo (these commands assume `~/Documents/claude-setup`). Then, from the project root, see what differs:
```sh
diff -rq ~/Documents/claude-setup/.claude/commands .claude/commands
diff -q ~/Documents/claude-setup/CLAUDE.md CLAUDE.md
ls AGENTS.md docs/templates/task-card.md scripts/pre-commit.sh
```
For each file that differs, run `diff` on it. Copy the new version over only if the project's side has nothing you added on purpose; otherwise merge by hand. Copy in any file `ls` says is missing, then do the matching setup steps above.

## The stages

### Stage 1: Frame

1. Pick your starting point:
   - **Existing code:** run `/frame-code`. Claude writes `docs/01-goal.md` and marks each claim (code) or (inferred).
   - **New project:** copy `docs/templates/goal-template.md` to `docs/01-goal.md`, fill it in, then run `/frame-audit`. Claude flags gaps and marks its additions (added).
2. Confirm or delete every (inferred) and (added) item, and answer each Open Question.
3. Add `NOTE:` lines where something is wrong, then run `/notes docs/01-goal.md` until no notes remain.
4. Check that Success State holds 3–5 checks you could run yourself.
5. Commit `01-goal`.

### Stage 2: Research

1. Run the research you need. Each command writes its own file:
   - `/research-goal`: what it takes to build the goal (approaches, architecture, libraries, risks)
   - `/research-code <repo URL and branches>`: a prior codebase
   - `/research-market`: competitors and alternatives, with web sources
   - `/research-system <subsystem>`: one part of the existing code
   - `/research-bug <symptom>`: a bug hunt
2. **If you have several research files,** run `/research-merge`. It writes one `NN-research.md` with a recommendation, the conflicts and which side it picks, every source, and the decisions it needs from you. Later stages read only the merged file.
3. Next to each recommendation, write a `NOTE:` saying keep, change, or reject, and why. Then run `/notes docs/NN-research.md` until clean. If the file reads long, run `/concise` on it.
4. Commit `NN-research`.

### Stage 3: Scope

1. Run `/scope`. Claude writes `NN-scope.md`: phases in build order, features under each, and a release line.
2. Tick each feature you approve and delete the rest. Everything above the release line ships; everything below waits.
3. Add notes and run `/notes docs/NN-scope.md` until clean.
4. Commit `NN-scope`.

### Stage 4: Plan

Do this once per feature, in build order.

1. Create a branch: `git checkout -b <feature>`
2. Run `/plan <feature>`. For UI work, name the patterns to avoid: `no cream backgrounds, no pill buttons, no numbered section labels`.
3. Add `NOTE:` lines that correct assumptions, reject approaches, add constraints, or supply domain knowledge. Run `/notes docs/NN-<feature>-plan.md`, and decide on any note Claude disagreed with. Repeat until you have nothing left to say.
4. Check that the plan ends with a checklist of task cards and a verification section copied from Success State.
5. Commit `NN-<feature>-plan`.

### Stage 5: Build

1. Pick who builds each task:
   - **Claude:** `/build docs/NN-<feature>-plan.md`, or add `phase 2` to build one phase.
   - **Local model** (a task card of up to 3 files with an exact check, personal Mac only): `/delegate <plan file> · <task>`. If you've restarted since you last used it, run the GPU memory command from machine setup first.
2. The hook sends type, lint, and test errors back to Claude until they pass. Claude ticks tasks and commits after each phase. If it stops early, see "When something goes wrong".
3. Approve any CLAUDE.md line Claude proposes after a repeated mistake, if the line is right.
4. With every box ticked, run `/diff-review <feature>` in a new session. Claude writes its findings to `NN-<feature>-review.md` and fixes nothing.

### Stage 6: Refine

1. Run `/refine @<folder>`, one folder per run. Claude simplifies without changing behavior, tests after each file, and commits.
2. Read its list of what it merged and what it left alone, then click through the affected screens.

### Stage 7: Review

1. Use the app as a user would. Add each problem as a numbered item under "My review" in `NN-<feature>-review.md`. Save screenshots of visual problems in `docs/screenshots/<feature>/` and name each one in its item.
2. Run `/fix docs/NN-<feature>-review.md`. Claude turns the list into a checklist, then fixes, checks, ticks, and commits each item, writing a failing test first for bugs where a test setup exists.
3. Answer the questions it left under conflicting items, then run `/fix` again in a new session. It skips ticked items.
4. With every box ticked, re-test the screens yourself.
5. Commit and merge: `git add docs && git commit -m "NN-<feature>-review" && git checkout main && git merge <feature>`

### Stage 8: Launch

1. Run `/security`. Claude writes `NN-security-review.md` and fixes nothing.
2. Delete findings you disagree with, then run `/fix docs/NN-security-review.md`.
3. Run `/launch <version>`, such as `/launch 0.1.0`. Claude writes `NN-launch-0-1-0.md`, does its own items, and lists yours with exact steps.
4. Work through your items in order, confirming each before the next.
5. Commit and tag: `git add docs && git commit -m "NN-launch-0-1-0" && git tag v0.1.0`

For the next release, write a new scope file and run stages 4–8 again.

## Shortcuts

Use the smallest path that still puts a gate before code changes.

| Situation | Steps |
| --- | --- |
| Small change (one or two files, under an hour) | 1. Branch. 2. Switch Claude Code to plan mode and describe the change. 3. Correct its plan in chat. 4. Approve, let it build, check the result. 5. Merge. |
| Bug with a known symptom | 1. Branch. 2. `/research-bug <symptom>`. 3. Delete any bug you doubt. 4. `/fix docs/NN-<bug>-research.md` in a new session. 5. Merge. |
| One task card-sized job (personal Mac) | 1. Worktree. 2. `/delegate <task>`. 3. Read Claude's report, and do any device check. 4. Merge. |
| Independent features in the scope file | 1. Confirm they share no files or dependencies. 2. Ask Claude: `Create a git worktree and branch for each of <feature-a> and <feature-b>.` 3. Open a session in each worktree and run stages 4–7. 4. Merge one at a time, running the tests after each. |
| New feature on a live project | Run `/scope` for a new scope file with the feature, then stages 4–7. |

## When something goes wrong

| Symptom | Fix |
| --- | --- |
| Claude stops with a summary while tasks remain | Paste `Continue with the open items in the plan. If one is blocked, say what blocks it.` After two nudges on one task, find the blocker yourself. |
| Claude skipped part of the plan | Run `/build` on the missed tasks in a new session. Compaction may have pushed the plan out of view, but the file still has it. |
| Claude reports "done" without testing | Check that CLAUDE.md has its Verification section and that the hook fires. Then: `Run the real check for <task> and show me the output.` |
| Claude adds features, files, or tests you didn't ask for | Add them to Non-Goals in `01-goal.md`, or approve a CLAUDE.md line against them. Revert with `git checkout -- <file>`. |
| Research reads like it came from memory | Rerun it with `Use web search and link every source.` Check that the sources are recent. |
| The UI looks generic | Name the exact patterns to avoid, and add each new default to the list. |
| A phase broke something | `git revert` its commit, add a `NOTE:` to the plan saying what broke, and rerun `/build` for that phase. |
| A correct fix doesn't change the bug | Check what's deployed (migrations, server functions, config) before writing another fix. |
| A doc got the wrong number | Rename it to the next unused number before anything refers to it. |
| You lost your place | `ls docs` shows the last stage you started (highest number); `git log --oneline` shows the last commit within it. |
| Every commit is refused right after setup | Run `./scripts/pre-commit.sh` to see which check fails. If it's a check the project doesn't have, edit `EDIT PER PROJECT`. |
| `/delegate` stops with "GPU memory limit not set", or oMLX fails to load the 35B or runs very slowly | You've restarted since you last set it. Run `sudo sysctl iogpu.wired_limit_mb=28672`, restart oMLX, then rerun `/delegate`. |
| The local model reports BLOCKED | The card was too big or unclear. Fix the card, or have Claude build that task. |
| The local model follows Claude's rules, or ignores the card rules | Check that `~/.config/opencode/AGENTS.md` and the project's `AGENTS.md` both exist. Without a project `AGENTS.md`, OpenCode loads `CLAUDE.md` instead. |
| The gate refuses the local model's commit | Read the error it prints, and send it back to the local model as one instruction. |
| The local model builds a test harness | Add the folder under "No test setup" in `AGENTS.md`, and fix the card, not the code. |
