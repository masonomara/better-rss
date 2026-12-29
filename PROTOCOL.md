# How to Run the Antigravity Build Process

Dec 28, 2026 · @Mason O'Mara

Set up each Mac once and each project once, then run the eight stages in order in Zed's Agent Panel (backed by Google Antigravity via ACP). The files in this repo are the source of truth: copy them, don't retype them.

## Quick reference

| Stage | Run | Model · thinking | You end with | Gate |
| --- | --- | --- | --- | --- |
| 1. Frame | `/frame-code` or `/frame-audit` | Neon · medium | `01-goal.md` | Every open question answered |
| 2. Research | `/research-goal`, `-code`, `-market`, `-system`, `-bug`; then `/research-merge` if there are several | Neon · high (`/research-bug`: extra) | `02-research.md` (or `02-<topic>-research.md`) | Your notes resolved |
| 3. Scope | `/scope` | Neon · medium | `03-scope.md` (or `NN-scope.md`) | Features ticked, release line agreed |
| 4. Plan | `/plan-feature`, then `/notes` until clean | Neon · high | `NN-<feature>-plan.md` | No `NOTE:` left |
| 5. Build | `/build` (or `/delegate` per task card), then `/diff-review` | Neon · medium (or Orchestrator for `/build`) | code, ticked plan, `NN-<feature>-review.md` | Boxes ticked, checks pass |
| 6. Refine | `/refine` | Neon · medium | a diff with no behavior change | Tests pass |
| 7. Review | `/fix` (or `/delegate` per item) | Neon · medium | ticked review file | Every item ticked |
| 8. Launch | `/security`, then `/fix`, then `/launch` | Neon · high for `/security`; medium after | `NN-launch-X-Y-Z.md` | Your items confirmed |

Stages 4–7 repeat for each feature above the release line.

## Models, thinking level, and sessions

**Models.** Gemini Neon (or Gemini Carbon) runs every stage by default. Switch to **Gemini Helium** in Zed's model picker for mechanical work where the plan already makes every decision: a build phase sized S, or a short `/fix` list of small, local items. For `/build`, **Orchestrator** (pairing a Neon or Carbon planner with a Helium executor in one turn) gives faster execution with automatic re-planning on friction. The local model never runs a stage; it only carries out a single task card that Antigravity hands it with `/delegate`, on the personal Mac.

**Thinking level.** Use the level in the table via Zed's **Thinking level** picker (`Low`, `Medium`, `High`, `Extra`). If a stage is slow or expensive, lower it one level before you change the prompt. If answers miss detail on a hard problem, raise it one level, or switch from Helium to Neon. (When **Orchestrator** is selected, planner and executor effort are configured in Orchestrator settings rather than the standalone Thinking level picker.)

**Modes.** Zed's **Mode** picker exposes `Default` (ask per your CLI permission rules), `Accept edits` (auto-approve workspace edits), `Auto` (sandboxed auto-approve where available), and `Plan` (research and plan before editing).

**Sessions.** Start a new Antigravity thread in Zed's Agent Panel (`+` → **Antigravity**) before every command that writes a new doc or changes code from one. That is every command except `/notes` and `/concise`. Check the Model and Thinking level pickers on each new thread.

Stay in the same thread only to follow up on what that thread just made: `/notes` and `/concise` on its doc, or a nudge to keep going. Commands read what they need from `docs/`, so old chat adds cost and noise. A review also needs a thread that didn't write the code.

A new thread for each of these:
- each research command, and then `/research-merge`
- each `/plan-feature`, and each `/build` run (one phase per thread when a plan has more than two phases)
- `/diff-review`, `/refine` (one folder per run), each `/fix` run, `/security`, and `/launch`

**Commits.** Antigravity commits code once its checks pass. You commit docs: `git add docs && git commit -m "<file name>"`.

## File naming

Goal is `01-goal.md`. Every research doc always uses `02-` (`02-<topic>-research.md`, merged as `02-research.md`), even when you run several different research commands. Scope starts at `03-scope.md`, and every subsequent non-research doc is `NN-<topic>-<type>.md` with the next unused two-digit number in `docs/`. The full rules are in `docs/README.md`, and Antigravity follows them through `GEMINI.md`. For a non-research doc you make by hand, run `ls docs` and take the next number.

```text
docs/
  01-goal.md
  02-codebase-research.md
  02-competitors-research.md
  02-research.md                  merged from 02-codebase and 02-competitors
  03-scope.md
  04-notifications-plan.md
  05-notifications-review.md
  06-security-review.md
  07-launch-0-1-0.md
```

## Machine setup (once per Mac)

### Antigravity in Zed (every Mac)

- [ ] **Zed 0.140.0 or later.**
- [ ] **Install Antigravity from the ACP Registry:** in Zed, open the Command Palette (`Cmd+Shift+P`), run `agent: open settings`, go to **External Agents > Add > Install from Registry**, search for **Antigravity**, and click **Install**. Zed downloads and keeps `agy acp --process-per-session` updated automatically (Antigravity CLI v1.6+).
- [ ] **Sign in:** open the **Agent Panel**, click **`+`**, choose **Antigravity** under **External Agents**, and sign in with your Google Account.
- [ ] **Permissions and sandbox:** `mkdir -p ~/.gemini/antigravity-cli && cp antigravity/settings.json.example ~/.gemini/antigravity-cli/settings.json` (or merge its `enableTerminalSandbox`, `toolPermission`, and `permissions` keys into the config you have). Zed's own `agent.tool_permissions` UI settings do not govern external ACP agents—Antigravity in Zed reads `~/.gemini/antigravity-cli/settings.json` (`Deny > Ask > Allow`). Only add a custom `agent_servers` entry in Zed's `settings.json` if you need custom `agy acp` flags.

### Local model for `/delegate` (personal Mac only)

You need this only for `/delegate`.

- [ ] **llama.cpp**, built at `~/llama.cpp`: `git clone https://github.com/ggml-org/llama.cpp ~/llama.cpp && cmake -S ~/llama.cpp -B ~/llama.cpp/build && cmake --build ~/llama.cpp/build --config Release -j`. `scripts/local-model.sh` runs `~/llama.cpp/build/bin/llama-server`; set `LLAMA_SERVER` to use another path.
- [ ] **The local model, MiniCPM5 15B-A2.5B** (about 9 GB). It downloads into the Hugging Face cache the first time `scripts/local-model.sh` runs. The phase bench (Dec 2026) chose it: it passed every Do task, wrote the tests and ticked the plan, and stays in the green on a 32 GB Mac with other apps open. Keep `~/.cache/huggingface/hub/models--openbmb--MiniCPM5-15B-A2.5B-GGUF` out of any cleanup app.
- [ ] **OpenCode 2.4.4**, from the v2 install script: `curl -fsSL https://opencode.ai/v2/install | bash -s -- --version 2.4.4` (tested baseline; newer v2.6+ releases stay compatible and add background compaction). Don't use Homebrew; it installs 1.x, which has a different config format.
- [ ] **The OpenCode config:** `cp opencode/opencode.jsonc.example ~/.config/opencode/opencode.jsonc` from this repo, or merge its `llamacpp` provider into the config you have. Its 69,632-token limit matches the server's window.
- [ ] **The task card rules:** `mkdir -p ~/.config/opencode && cp opencode/AGENTS.md ~/.config/opencode/AGENTS.md` from this repo. OpenCode loads it on every run.
- [ ] **Card and log folders:** `mkdir -p ~/do-cards ~/do-logs`

The local model runs on llama.cpp, not oMLX: llama.cpp reuses the conversation between steps, and oMLX ran out of memory on long prompts in the bench. Nothing needs setting after a restart. `/delegate` starts the server when it isn't running, and `./scripts/local-model.sh stop` frees its memory.

## Project setup (once per project)

About 10 minutes.

- [ ] **Copy the files.** From the project root:
  ```sh
  git clone --depth 1 https://github.com/masonomara/antigravity-setup ~/Documents/antigravity-setup
  cp -Rn ~/Documents/antigravity-setup/{.agents,docs,scripts,GEMINI.md,AGENTS.md} .
  mkdir -p docs/screenshots
  ```
  `-n` keeps any file the project already has. Merge those by hand.
- [ ] **Fill in `AGENTS.md`.** Replace each `<...>` with this project's stack, commands, and layout. Antigravity loads `GEMINI.md` and `AGENTS.md` together; OpenCode loads only `AGENTS.md` (and `~/.config/opencode/AGENTS.md`) on every `/delegate`. Keep `GEMINI.md` and `AGENTS.md` lean (24 KB per file; 20,000-token rules budget, separate from the 20,000-token skills + MCP budget) and put language- or path-specific rules in `.agents/rules/*.md` with `trigger: glob` frontmatter instead of bloating `AGENTS.md`.
- [ ] **Check the Stop hook.** `.agents/hooks.json` runs `scripts/stop-check.sh` once when Antigravity finishes a turn with uncommitted code changes (it skips clean trees and docs-only `docs/` or `*.md` edits), running whichever of `typecheck`, `lint`, and `test` exist in `package.json` and feeding any failure back to Antigravity (using `continuationActive` so it can't loop forever). Make sure the workspace is trusted in Zed—Restricted Mode blocks workspace `.agents/hooks.json`. Add checks outside `package.json` under `EDIT PER PROJECT` in `scripts/stop-check.sh`. To test it, ask Antigravity to introduce one type error and then stop.
- [ ] **Install the pre-commit gate.** `ln -sf ../../scripts/pre-commit.sh .git/hooks/pre-commit`. It runs the project's `typecheck` and `test` scripts, if they exist, on exactly what is staged, using whichever package manager the lockfile names. It refuses the commit if any check fails. Add checks that live outside `package.json` (Python tests, a native build) under `EDIT PER PROJECT`. Then test it: `./scripts/pre-commit.sh; echo "exit: $?"` should end with `exit: 0`.
- [ ] **Confirm the skills load.** Open a new Antigravity thread in Zed and type `/`. All 19 custom skills should appear (including `/plan-feature`, alongside Antigravity's built-in commands like `/plan`).
- [ ] **Commit.** `git add -A && git commit -m "Set up Antigravity workflow"`
- [ ] **Test `/delegate`** (personal Mac). Run `git checkout -b delegate-test`, then in Zed's Antigravity thread run `/delegate Rename one unclear local variable in <file> and run the typecheck`. When Antigravity reports back, run `grep -A6 RESULT ~/do-logs/<card-id>.log`. You should see `RESULT: DONE` and a commit hash. (Use `grep`, not `tail`: OpenCode prints the diff after the result.) Clean up with `git checkout - && git branch -D delegate-test`.

If a skill or hook misbehaves, run `/antigravity-guide` or `/agy-customizations` in chat to check how your version handles it.

## Update a project set up with an older version

Pull your copy of this repo (these commands assume `~/Documents/antigravity-setup`). Then, from the project root, see what differs:
```sh
diff -rq ~/Documents/antigravity-setup/.agents/skills .agents/skills
diff -q ~/Documents/antigravity-setup/.agents/hooks.json .agents/hooks.json
diff -q ~/Documents/antigravity-setup/GEMINI.md GEMINI.md
ls AGENTS.md docs/templates/task-card.md scripts/stop-check.sh scripts/pre-commit.sh scripts/local-model.sh
```
For each file that differs, run `diff` on it. Copy the new version over only if the project's side has nothing you added on purpose; otherwise merge by hand. Copy in any file `ls` says is missing, then do the matching setup steps above. (Keeping `.agents/skills/` committed per repo makes Remote Agents and team sharing work out of the box; if you ever want single-source local updates instead, point `~/.gemini/config/skills.json` at this repo's `.agents/skills`.)

## The stages

### Stage 1: Frame

1. Pick your starting point:
   - **Existing code:** run `/frame-code`. Antigravity writes `docs/01-goal.md` and marks each claim `(code)` or `(inferred)`.
   - **New project:** copy `docs/templates/goal-template.md` to `docs/01-goal.md`, fill it in, then run `/frame-audit`. Antigravity flags gaps and marks its additions `(added)`.
2. Confirm or delete every `(inferred)` and `(added)` item, and answer each Open Question (built-in `/grill-me` works well here if you want to answer questions one at a time).
3. Add `NOTE:` lines where something is wrong, then run `/notes docs/01-goal.md` until no notes remain.
4. Check that Success State holds 3–5 checks you could run yourself.
5. Commit `01-goal`.

### Stage 2: Research

1. Run the research you need. Each skill writes its own file:
   - `/research-goal`: what it takes to build the goal (approaches, architecture, libraries, risks)
   - `/research-code <repo URL and branches>`: a prior codebase
   - `/research-market`: competitors and alternatives, with web sources
   - `/research-system <subsystem>`: one part of the existing code
   - `/research-bug <symptom>`: a bug hunt
2. **If you have several research files,** run `/research-merge`. It writes `02-research.md` with a recommendation, the conflicts and which side it picks, every source, and the decisions it needs from you. Later stages read only the merged file.
3. Next to each recommendation, write a `NOTE:` saying keep, change, or reject, and why. Then run `/notes docs/02-research.md` until clean. If the file reads long, run `/concise` on it.
4. Commit `02-research`.

### Stage 3: Scope

1. Run `/scope`. Antigravity writes `03-scope.md` (or the next unused `NN-scope.md` for a later release): phases in build order, features under each, and a release line.
2. Tick each feature you approve and delete the rest. Everything above the release line ships; everything below waits.
3. Add notes and run `/notes docs/03-scope.md` until clean.
4. Commit `03-scope`.

### Stage 4: Plan

Do this once per feature, in build order.

1. Create a branch: `git checkout -b <feature>`
2. Run `/plan-feature <feature>`. (Use `/plan-feature`, not Antigravity's built-in `/plan`, so you get a numbered `docs/` plan with task cards.) For UI work, name the patterns to avoid: `no cream backgrounds, no pill buttons, no numbered section labels`.
3. Add `NOTE:` lines that correct assumptions, reject approaches, add constraints, or supply domain knowledge. Run `/notes docs/NN-<feature>-plan.md`, and decide on any note Antigravity disagreed with. Repeat until you have nothing left to say.
4. Check that the plan ends with a checklist of task cards and a verification section copied from Success State. Each card should list its test files beside the files it changes, and give a Size under about 100 lines. Split any card that has more than 3 files of real change, unless every file gets the same mechanical edit.
5. Commit `NN-<feature>-plan`.

### Stage 5: Build

1. Pick who builds each task:
   - **Antigravity:** `/build docs/NN-<feature>-plan.md`, or add `phase 2` to build one phase.
   - **Local model** (a task card of up to 3 changed files plus their tests, or 6 for one mechanical edit, with an exact check; personal Mac only): `/delegate <plan file> · <task>`. The first card after a restart waits about a minute while the model loads.
2. The Stop hook sends type, lint, and test errors back to Antigravity until they pass. Antigravity ticks tasks and commits after each phase. If it stops early, see "When something goes wrong".
3. Approve any `GEMINI.md` line Antigravity proposes after a repeated mistake (or run built-in `/learn`), if the line is right.
4. With every box ticked, run `/diff-review <feature>` in a new thread. Antigravity writes its findings to `NN-<feature>-review.md` and fixes nothing.

### Stage 6: Refine

1. Run `/refine @<folder>`, one folder per run. Antigravity simplifies without changing behavior, tests after each file, and commits.
2. Read its list of what it merged and what it left alone, then click through the affected screens.

### Stage 7: Review

1. Use the app as a user would (or use built-in `/browser` for web UI checks). Add each problem as a numbered item under "My review" in `NN-<feature>-review.md`. Save screenshots of visual problems in `docs/screenshots/<feature>/` and name each one in its item.
2. Run `/fix docs/NN-<feature>-review.md`. Antigravity turns the list into a checklist, then fixes, checks, ticks, and commits each item, writing a failing test first for bugs where a test setup exists.
3. Answer the questions it left under conflicting items, then run `/fix` again in a new thread. It skips ticked items.
4. With every box ticked, re-test the screens yourself.
5. Commit and merge: `git add docs && git commit -m "NN-<feature>-review" && git checkout main && git merge <feature>`

### Stage 8: Launch

1. Run `/security`. Antigravity writes `NN-security-review.md` and fixes nothing.
2. Delete findings you disagree with, then run `/fix docs/NN-security-review.md`.
3. Run `/launch <version>`, such as `/launch 0.1.0`. Antigravity writes `NN-launch-0-1-0.md`, does its own items, and lists yours with exact steps.
4. Work through your items in order, confirming each before the next.
5. Commit and tag: `git add docs && git commit -m "NN-launch-0-1-0" && git tag v0.1.0`

For the next release, write a new scope file and run stages 4–8 again.

## Shortcuts

Use the smallest path that still puts a gate before code changes.

| Situation | Steps |
| --- | --- |
| Small change (one or two files, under an hour) | 1. Branch. 2. Switch Zed's Mode picker to **Plan** (or run built-in `/plan`) and describe the change. 3. Correct its plan in chat. 4. Approve, let it build, check the result. 5. Merge. |
| Bug with a known symptom | 1. Branch. 2. `/research-bug <symptom>`. 3. Delete any bug you doubt. 4. `/fix docs/02-<bug>-research.md` in a new thread. 5. Merge. |
| One task card-sized job (personal Mac) | 1. Worktree. 2. `/delegate <task>`. 3. Read Antigravity's report, and do any device check. 4. Merge. |
| Independent features in the scope file | 1. Confirm they share no files or dependencies. 2. Ask Antigravity: `Create a git worktree and branch for each of <feature-a> and <feature-b>.` 3. Open each worktree in Zed (or a separate thread per worktree) and run stages 4–7. 4. Merge one at a time, running the tests after each. (For one large feature that splits into parallel workers with a verifier, `/swarm` or Dynamic Workflows are also available.) |
| Long unattended `/build` or `/fix` | Because `GEMINI.md`, `AGENTS.md`, and `.agents/skills/` are committed in git, run the plan on **Remote Agents** (isolated cloud sandbox) or steer a local run from web/mobile with **Remote Control**. |
| New feature on a live project | Run `/scope` for a new scope file with the feature, then stages 4–7. |

## When something goes wrong

| Symptom | Fix |
| --- | --- |
| Antigravity stops with a summary while tasks remain | Paste `Continue with the open items in the plan. If one is blocked, say what blocks it.` After two nudges on one task, find the blocker yourself. |
| Antigravity skipped part of the plan | Run `/build` on the missed tasks in a new thread. Compaction may have pushed the plan out of view, but the file still has it. |
| Antigravity reports "done" without testing | Check that `GEMINI.md` has its Verification section and that `.agents/hooks.json` + `scripts/stop-check.sh` are in place and executable. Then: `Run the real check for <task> and show me the output.` |
| Antigravity adds features, files, or tests you didn't ask for | Add them to Non-Goals in `01-goal.md`, or approve a `GEMINI.md` line against them. Revert with `git checkout -- <file>`. |
| Research reads like it came from memory | Rerun it with `Use web search and link every source.` Check that the sources are recent. |
| The UI looks generic | Name the exact patterns to avoid, and add each new default to the list. |
| A phase broke something | `git revert` its commit, add a `NOTE:` to the plan saying what broke, and rerun `/build` for that phase. |
| A correct fix doesn't change the bug | Check what's deployed (migrations, server functions, config) before writing another fix. |
| A doc got the wrong number | Rename it before anything refers to it (`02-` for research, or the next unused number for other docs). |
| You lost your place | `ls docs` shows the last stage you started (highest number); `git log --oneline` shows the last commit within it. |
| A skill doesn't appear under `/` in Zed | Check that it lives at `.agents/skills/<name>/SKILL.md` (one level deep, Agent Skills standard) with valid YAML frontmatter, then start a new Antigravity thread. |
| A rule or skill is silently ignored | Check that `.agents/rules/*.md` files start with a valid YAML `trigger` (`always_on`, `glob`, or `model_decision` — invalid triggers are discarded), and keep rule files under 24 KB and total rules / skills+MCP descriptions within their 20,000-token budgets. |
| Every commit is refused right after setup | Run `./scripts/pre-commit.sh` to see which check fails. If it's a check the project doesn't have, edit `EDIT PER PROJECT`. |
| The Stop hook doesn't fire or never blocks | First confirm the workspace is **trusted** in Zed (Restricted Mode blocks `.agents/hooks.json`). Remember clean trees and docs-only (`docs/` or `*.md`) turns skip by design. Otherwise check `~/.gemini/antigravity-cli/log/acp-*.log`, confirm `scripts/stop-check.sh` is executable (`chmod +x`), and test it directly with a sample JSON payload on stdin. |
| `/delegate` stops because the local model didn't start | Read the log lines it shows. `Port 8080 is taken`: stop whatever holds it. `llama-server not found`: build llama.cpp (machine setup). A download error: check the network, then rerun. |
| OpenCode logs `ECONNREFUSED` | The server stopped mid-run. Run `./scripts/local-model.sh`, then rerun `/delegate`. |
| The local model puts several fixes in one commit | The card held more than one change. Split it into one card per change. |
| The local model reports BLOCKED | The card was too big or unclear. Fix the card, or have Antigravity build that task. |
| The local model ignores the card rules | Check that `~/.config/opencode/AGENTS.md` and the project's `AGENTS.md` both exist. |
| The gate refuses the local model's commit | Read the error it prints, and send it back to the local model as one instruction. |
| The local model builds a test harness | Add the folder under "No test setup" in `AGENTS.md`, and fix the card, not the code. |
