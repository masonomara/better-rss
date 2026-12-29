# Diff Review: Tagger Reliability & Classifier Fold (Phase 1)

Reviewed branch `phase-1` (`4cedc6e`) against `master` (`7e07d83`) and [04-tagger-classifier-fold-plan.md](04-tagger-classifier-fold-plan.md) (Phase 1 of [03-scope.md](03-scope.md)).

Automated check run during review: `pnpm -s typecheck && pnpm -s test && pnpm -s deno:check` passed (62 test files, 863 tests).

## Findings

- [x] 1. **Bug — Misleading model name when guard output is unreadable** (`packages/server/src/classify.ts:125`, mirrored in `packages/server/test/classify.test.ts:177-182`):
  `if (!guard || !tagger) throw new Error(\`workers ai returned unreadable output for ${TOPIC_MODEL}\`);` blames `TOPIC_MODEL` (`@cf/google/gemma-4-26b-a4b-it`) even when `GUARD_MODEL` (`@cf/meta/llama-guard-3-8b`) produced the unreadable output. Checking `!guard` and `!tagger` separately (or naming the failing model) makes production error logs accurate.
  - Files: `packages/server/src/classify.ts`, `packages/server/test/classify.test.ts`
  - Check: `pnpm -s typecheck && pnpm -s test packages/server/test/classify.test.ts && pnpm -s deno:check`

- [x] 2. **Bug (minor) — `extractModelOutput` stops on `result.response: null`** (`packages/server/src/classify.ts:55`):
  `if (object.response !== undefined) return object.response;` returns `null` without checking `object.choices` if a Workers AI envelope ever contains `response: null` alongside `choices: [...]`. Checking `object.response !== undefined && object.response !== null` prevents a false null.
  - Files: `packages/server/src/classify.ts`, `packages/server/test/classify.test.ts`
  - Check: `pnpm -s typecheck && pnpm -s test packages/server/test/classify.test.ts && pnpm -s deno:check`

- [ ] 3. **Missed task — Success State checkbox left unticked** (`docs/04-tagger-classifier-fold-plan.md:183`):
  Under `How We'll Verify It`, the `docs/01-goal.md` Success State check (`Pasting https://www.theverge.com in Explore shows a preview card...`) is still unchecked (`- [ ]`).
  - Files: `docs/04-tagger-classifier-fold-plan.md`
  - Check: Manual iOS app verification (Explore → paste `https://www.theverge.com` → preview card → tap Follow → items appear in Feed tab after pull to refresh)
  - Question: Cannot verify the iOS UI flow from the CLI — can you confirm this check passes on device/simulator so we can tick `docs/04-tagger-classifier-fold-plan.md:183`?

- [ ] 4. **Missed task (partial) — Task 4.2 cost report used estimated neurons and manual pre-teardown invoke** (`docs/04-tagger-classifier-fold-plan.md:364-365`, `docs/04-tagger-classifier-fold-plan.md:375-377`):
  - Step 6 calls for observed 30-day Workers AI neurons from the Cloudflare dashboard; the recorded `pnpm cost:report --neurons 5500` run used an estimate (`est. ~16 neurons/feed across 328 feeds`).
  - Step 5 and the live verification check call for confirming a scheduled `pg_cron` `tagger` tick has zero errors *after* unsetting `CLASSIFY_URL`/`CLASSIFY_KEY` and deleting `better-rss-classify`; the recorded check (`net.http_post` `req_id = 3474`) was a manual trigger run before teardown.
  - Files: `docs/04-tagger-classifier-fold-plan.md`
  - Check: Confirm a post-teardown scheduled `pg_cron` `tagger` tick succeeded with HTTP 200 and zero errors, and run `ENV_FILE=.env.production pnpm cost:report --neurons <observed_30d_neurons>` with observed 30-day Cloudflare dashboard neurons
  - Progress: Verified post-teardown scheduled `pg_cron` `tag-feeds` tick (`2026-12-29 15:20:00 UTC`, `status = succeeded`, `0 rows`) and recorded it in `docs/04-tagger-classifier-fold-plan.md`.
  - Question: What is the observed 30-day Workers AI neuron count in the Cloudflare dashboard so we can run `ENV_FILE=.env.production pnpm cost:report --neurons <n>` and close this item?

- [x] 5. **Outside plan — Split pre-Phase-1 workflow and planning commits onto their own branch** (`3501812`..`fbf6b26`: `.agents/`, `.claude/`, `GEMINI.md`, `PROTOCOL.md`, `scripts/stop-check.sh:1-153`, `scripts/pre-commit.sh:23`, `docs/README.md`, `docs/01-goal.md`, `docs/02-goal-research.md`, `docs/02-research.md`, `docs/03-scope.md`):
  Because commits `3501812`..`fbf6b26` sit cleanly at the base of `phase-1` right before Phase 1 starts (`81819bd`), we can tag/branch `fbf6b26` (e.g. `git branch workflow-and-planning fbf6b26`) without touching or rebasing `phase-1`. Merging that branch into `master` first will leave `phase-1` containing only Phase 1 work.
  - Files: none (git branch `workflow-and-planning` at `fbf6b26`)
  - Check: `git rev-parse --short workflow-and-planning` prints `fbf6b26` and `git log --oneline master..workflow-and-planning` lists `3501812`..`fbf6b26`

## My review
