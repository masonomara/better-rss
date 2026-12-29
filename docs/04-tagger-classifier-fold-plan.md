# Phase 1 Plan: Tagger Reliability & Classifier Fold

Implements Phase 1 of [03-scope.md](03-scope.md) against [01-goal.md](01-goal.md) and [02-research.md](02-research.md):
1. Verify production tagger status and replace the deprecated Workers AI topic model, confirming cost with `pnpm cost:report`.
2. Fold `workers/classify` into the `tagger` Edge Function and CLI by calling Cloudflare Workers AI directly over its REST API, then remove `workers/classify`, `CLASSIFY_URL`, and `CLASSIFY_KEY`.

No UI changes are involved; all work is in `packages/server`, `supabase/functions/tagger`, `workers/classify`, workspace config, and operator docs.

---

## Approach and Why

### 1. Replace the deprecated topic model with `@cf/google/gemma-4-26b-a4b-it`
Cloudflare deprecated and removed `@cf/meta/llama-3.1-8b-instruct-fp8-fast` on 2026-11-20 (returning HTTP `410 Gone` / error code `5028`). Because `tagBatch` (`packages/server/src/tagger.ts`) catches per-feed errors, increments `report.failed`, and leaves failed feeds untagged for 15-minute retry, a retired topic model silently stalls new feeds from entering Explore (`private.explore_feeds` requires `safety = 'ok'` from `private.feed_reviews`).

- **Guard model stays `@cf/meta/llama-guard-3-8b`** ($0.484/M input tokens; still active).
- **Topic model moves to `@cf/google/gemma-4-26b-a4b-it`** ($0.10/M input, $0.30/M output), Cloudflare's recommended small replacement:
  - Output tokens are cheaper than the retired Llama 3.1 8B ($0.30/M vs. $0.384/M), and total cost is ~4.5×–10× cheaper than the other recommended option (`@cf/qwen/qwen3.8-27b` at $0.45/M input, $3.20/M output).
  - Estimated combined cost per feed (~400 guard input tokens + ~800 topic input tokens + ~80 topic output tokens) is ~28 neurons (~$0.0003/feed, ~$0.30 per 1,000 feeds), staying inside Cloudflare's 10,000 neurons/day free allowance up to ~350 newly tagged feeds/day.
  - Because Gemma 4 has a built-in thinking mode that can consume `max_tokens`, we pass `chat_template_kwargs: { enable_thinking: false }` alongside `response_format: { type: 'json_schema', json_schema: TAGGING_SCHEMA }`. Phase 1 verifies both flags against Cloudflare's live REST API before any code is written.

### 2. Call Cloudflare Workers AI directly over REST from `packages/server/src/classify.ts`
Today, `supabase/functions/tagger/index.ts` and `packages/server/src/cli/tag.ts` call `workerClassifier` (`packages/server/src/classify.ts`), which POSTs to a separate Cloudflare Worker (`workers/classify/src/index.ts`) authenticated with `x-classify-key`, and that Worker calls `env.AI.run(...)`. That extra hop requires maintaining a Wrangler deploy, `@cloudflare/workers-types`, `workerd`, and an extra shared secret (`CLASSIFY_KEY`), while providing no database access or state.

Moving the Workers AI REST call directly into `cloudflareClassifier(accountId, apiToken)` inside `packages/server/src/classify.ts`:
- Keeps the shared `Classify` contract (`(request: ClassifyRequest) => Promise<ClassifyResponse>`) unchanged, so `packages/core/src/topics.ts`, `packages/server/src/tagger.ts`, `packages/server/src/store.ts`, `packages/server/test/tagger.test.ts`, and all database schemas/RPCs (`claim_untagged_feeds`, `record_tagging`, `private.feed_reviews`, `public.feed_topics`) stay untouched.
- Serves both the `tagger` Edge Function (`supabase/functions/tagger/index.ts`) and the operator CLI (`packages/server/src/cli/tag.ts`) from one implementation.
- Respects Invariant 4 (`AGENTS.md`): Cloudflare Workers AI (`https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}`) is a fixed service called by name (like Apple), not a user- or feed-supplied URL, so calling `fetch` directly is valid and keeps `safe-fetch.ts` strictly for untrusted URLs.
- Supports both Cloudflare Workers AI REST response shapes via one small extractor:
  - Legacy `result.response` (used by `@cf/meta/llama-guard-3-8b` and older text models; string or parsed object).
  - OpenAI-compatible `result.choices[0].message.content` (used by `@cf/google/gemma-4-26b-a4b-it` and newer models; JSON string parsed and validated by `asTaggerOutput`).
- Surfaces Cloudflare error codes (such as `410` / `5028`) from the JSON `errors` array in thrown error messages so future model deprecations show up clearly in logs.
- Replaces `CLASSIFY_URL` + `CLASSIFY_KEY` with `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` (scoped to `Workers AI - Read` and `Workers AI - Edit`).

### 3. Expand-then-contract rollout
We add `cloudflareClassifier` beside `workerClassifier` first, switch callers (`tagger` and `cli/tag.ts`), delete `workers/classify` (whose `src/index.ts` imports `asClassifyRequest`) before deleting the legacy helpers from `classify.ts`, and finally clean up docs/gitignore and retire the live Cloudflare Worker only after staging and production tagging succeed. Every commit passes `pnpm typecheck && pnpm test && pnpm deno:check`. [NOTE: if you feel confident (and only if you feel 100% CONFIDENT) you can skip teh churn and just fully repalce this]
*(Implemented directly as a full replacement for Phases 2 & 3; the live Cloudflare Worker remains untouched until Phase 4.)*

---

## Alternatives Rejected

- **Keep `workers/classify` and only bump `TOPIC_MODEL`:** Leaves a separate Cloudflare Worker, Wrangler toolchain (`workerd`), and extra shared secret (`CLASSIFY_KEY`) to deploy and rotate for a single stateless proxy. Rejected by [01-goal.md](01-goal.md) and [03-scope.md](03-scope.md).
- **Use `@cf/qwen/qwen3.8-27b` as the topic model:** Costs $0.45/M input and $3.20/M output (~4.5× input and >10× output vs. `@cf/google/gemma-4-26b-a4b-it`) with no benefit for short 3-topic feed classification. Keep it only as a fallback if Phase 1 live testing reveals a Gemma 4 `json_schema` issue.
- **Call Cloudflare's `/ai/v1/chat/completions` OpenAI-compatible endpoint:** `@cf/meta/llama-guard-3-8b` uses the native `/ai/run/{model}` endpoint and text verdict format; using `/ai/run/{model}` for both models keeps one URL pattern, one envelope parser, and one auth path.
- **Inline the Workers AI fetch code inside `supabase/functions/tagger/index.ts`:** Would duplicate the classifier logic in `packages/server/src/cli/tag.ts` and lose Vitest coverage (`packages/server/test/classify.test.ts`). Keeping it in `packages/server/src/classify.ts` lets both Deno and Node share tested code.
- **Use `safeFetch` for Cloudflare API calls:** `safe-fetch.ts` exists for SSRF protection on arbitrary publisher URLs and does not support custom JSON POST bodies or bearer auth; fixed named services use `fetch` directly per Invariant 4.

---

## Files to Change

| File | Action | Purpose |
| --- | --- | --- |
| `packages/server/src/classify.ts` | change | Add `GUARD_MODEL`, `TOPIC_MODEL`, `asGuardVerdict`, `cloudflareClassifier` (Phase 2); remove `workerClassifier`, `asClassifyRequest`, `asClassifyResponse` (Phase 3) |
| `packages/server/test/classify.test.ts` | test | Add unit tests for `asGuardVerdict` and `cloudflareClassifier` (Phase 2); remove legacy `workerClassifier`/`asClassifyRequest`/`asClassifyResponse` tests (Phase 3) |
| `supabase/functions/tagger/index.ts` | change | Read `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` and call `cloudflareClassifier` |
| `packages/server/src/cli/tag.ts` | change | Read `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` and call `cloudflareClassifier` |
| `.env.example` | change | Replace `CLASSIFY_URL` / `CLASSIFY_KEY` with `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` |
| `workers/classify/` | delete | Remove `package.json`, `src/index.ts`, `tsconfig.json`, `wrangler.jsonc` (and any local untracked `.dev.vars`) |
| `package.json` | change | Drop `&& tsc -p workers/classify` from `typecheck` and `"workerd"` from `pnpm.onlyBuiltDependencies` |
| `pnpm-workspace.yaml` | change | Remove `- workers/*` |
| `pnpm-lock.yaml` | change | Regenerated via `pnpm install` so `pnpm install --frozen-lockfile` passes in CI |
| `.gitignore` | change | Remove Wrangler-only `.dev.vars` and `.wrangler/` entries |
| `README.md` | change | Update setup instructions, layout table, and `pnpm topics:tag` description |
| `AGENTS.md` | change | Remove `workers/classify` from Map, Invariant 4, Stack, Commands, Layout, and No test setup |
| `docs/03-scope.md` | tick | Tick both Phase 1 checkboxes once production verification passes |

Unchanged (verified):
- `packages/core/src/topics.ts` and `packages/core/test/topics.test.ts`
- `packages/server/src/tagger.ts` and `packages/server/test/tagger.test.ts`
- `supabase/functions/tagger/deno.json` (no new npm dependencies)
- `supabase/schemas/` and `supabase/migrations/` (no DB changes; `record_tagging` already stores arbitrary `model` text)

---

## Code Snippets for Non-Obvious Parts

### Workers AI REST client and dual-envelope parsing (`packages/server/src/classify.ts`)

Note: `Json` in `packages/core/src/database.types.ts` uses mutable `Json[]`, while `TAGGING_SCHEMA` in `packages/core/src/topics.ts` is declared `as const` (readonly arrays). Typing the request body with a narrow `AiRequest` avoids `readonly`-to-mutable `Json` errors without using `any` or `unknown`.

```ts
export const GUARD_MODEL = '@cf/meta/llama-guard-3-8b';
export const TOPIC_MODEL = '@cf/google/gemma-4-26b-a4b-it';

const CF_API = 'https://api.cloudflare.com/client/v4/accounts';

type AiMessage = { role: 'system' | 'user'; content: string };

type AiRequest = {
  messages: AiMessage[];
  max_tokens: number;
  temperature: number;
  response_format?: { type: 'json_schema'; json_schema: typeof TAGGING_SCHEMA };
  chat_template_kwargs?: { enable_thinking: boolean };
};

export function asGuardVerdict(value: Json): GuardVerdict | null {
  if (typeof value === 'string') return readGuard(value);
  const object = asObject(value);
  if (!object || typeof object.safe !== 'boolean') return null;
  return { safe: object.safe, categories: stringsOf(object.categories) };
}

function extractModelOutput(result: Json): Json | null {
  const object = asObject(result);
  if (!object) return null;
  if (object.response !== undefined) return object.response;
  if (Array.isArray(object.choices)) {
    const first = asObject(object.choices[0]);
    const message = asObject(first?.message);
    if (message?.content !== undefined) return message.content;
  }
  return null;
}

function parseJsonString(value: Json): Json | null {
  if (typeof value !== 'string') return value;
  try {
    const parsed: Json = JSON.parse(value);
    return parsed;
  } catch {
    return null;
  }
}

function errorSummary(body: Json | null): string {
  const errors = asObject(body)?.errors;
  const first = Array.isArray(errors) ? asObject(errors[0]) : null;
  if (!first) return '';
  const code = typeof first.code === 'number' ? String(first.code) : '';
  const message = typeof first.message === 'string' ? first.message : '';
  return [code, message].filter(Boolean).join(': ');
}

async function runWorkersAi(accountId: string, apiToken: string, model: string, payload: AiRequest): Promise<Json> {
  const url = `${CF_API}/${encodeURIComponent(accountId)}/ai/run/${model}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiToken}` },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30_000),
  });
  const body: Json = await response.json().catch(() => null);
  const detail = errorSummary(body);
  if (!response.ok) throw new Error(`workers ai ${model} answered ${response.status}${detail ? ` (${detail})` : ''}`);
  const envelope = asObject(body);
  if (!envelope || envelope.success !== true || envelope.result === undefined || envelope.result === null) {
    throw new Error(`workers ai ${model} failed${detail ? ` (${detail})` : ''}`);
  }
  return envelope.result;
}

export function cloudflareClassifier(accountId: string, apiToken: string): Classify {
  return async (request) => {
    const [guardResult, topicResult] = await Promise.all([
      runWorkersAi(accountId, apiToken, GUARD_MODEL, {
        messages: [{ role: 'user', content: guardPrompt(request.feed) }],
        max_tokens: 32,
        temperature: 0,
      }),
      runWorkersAi(accountId, apiToken, TOPIC_MODEL, {
        messages: [
          { role: 'system', content: TAGGING_SYSTEM },
          { role: 'user', content: taggingPrompt(request.feed, request.existing) },
        ],
        response_format: { type: 'json_schema', json_schema: TAGGING_SCHEMA },
        chat_template_kwargs: { enable_thinking: false },
        max_tokens: 400,
        temperature: 0,
      }),
    ]);

    const guardRaw = extractModelOutput(guardResult);
    const topicRaw = extractModelOutput(topicResult);
    const guard = guardRaw === null ? null : asGuardVerdict(guardRaw);
    const topicJson = topicRaw === null ? null : parseJsonString(topicRaw);
    const tagger = topicJson === null ? null : asTaggerOutput(topicJson);
    if (!guard || !tagger) throw new Error(`workers ai returned unreadable output for ${TOPIC_MODEL}`);
    return { guard, tagger, model: TOPIC_MODEL };
  };
}
```

### Updated Edge Function caller (`supabase/functions/tagger/index.ts`)

```ts
const accountId = Deno.env.get('CLOUDFLARE_ACCOUNT_ID');
const apiToken = Deno.env.get('CLOUDFLARE_API_TOKEN');
if (!accountId || !apiToken) return new Response('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required', { status: 500 });

const db = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false },
});
const report = await tagBatch(supabaseTaggerStore(db), cloudflareClassifier(accountId, apiToken), BATCH);
return Response.json(report);
```

---

## How We'll Verify It

### Relevant Success State check from `docs/01-goal.md`
- [ ] Pasting `https://www.theverge.com` in Explore shows a preview card. Tapping Follow adds a row to `follows`, and the feed's items appear in the Feed tab after a pull to refresh.

### Automated repo checks (must pass after every task card)
```sh
pnpm -s typecheck && pnpm -s test && pnpm -s deno:check
```
After removing `workers/classify` (Task 3.1):
```sh
pnpm install --frozen-lockfile && pnpm -s typecheck && pnpm -s test && pnpm -s deno:check
```
Targeted tests covering the classifier and tagging pipeline:
```sh
pnpm -s test packages/core/test/topics.test.ts packages/server/test/classify.test.ts packages/server/test/tagger.test.ts packages/server/test/db/topics.test.ts
```

### Live verification checks (staging first, then production)
1. **Model & REST contract probe (Task 1.1):** Direct `curl` calls to `/ai/run/@cf/meta/llama-guard-3-8b` and `/ai/run/@cf/google/gemma-4-26b-a4b-it` return HTTP 200 with parseable guard verdict and schema-valid topic JSON.
2. **Staging tagger (Task 4.1):** `ENV_FILE=.env.staging pnpm topics:tag` and a direct `POST /functions/v1/tagger` (with staging `x-worker-key`) both return `{ claimed, tagged, flagged, failed: 0 }` and insert rows in `private.feed_reviews` with `model = '@cf/google/gemma-4-26b-a4b-it'` and rows in `public.feed_topics`.
3. **Production tagger & cost report (Task 4.2):**
   - `ENV_FILE=.env.production pnpm topics:tag` drains any untagged backlog with `failed: 0`.
   - `ENV_FILE=.env.production pnpm cost:report --neurons <observed_30d_neurons>` reports monthly cost and cost per 1,000 feeds within budget.
   - Next pg_cron `tagger` tick succeeds with no errors in Supabase Edge Function logs, even after `better-rss-classify` Worker is deleted and `CLASSIFY_URL` / `CLASSIFY_KEY` are unset.

---

## Risks

1. **Gemma 4 `response_format` or `chat_template_kwargs` mismatch on `/ai/run/`:** Some OpenAI-compatible models on Workers AI expect `json_schema: { name, schema }` instead of flat `json_schema: TAGGING_SCHEMA`, or ignore/reject `chat_template_kwargs`.
   - *Mitigation:* Task 1.1 sends a live test request before Task 2.1 is written and records the exact accepted payload in this doc. If Gemma 4 rejects structured output, fall back to `@cf/qwen/qwen3.8-27b` or plain JSON prompting validated by `asTaggerOutput`.
2. **Batch latency inside the `tagger` Edge Function:** `tagBatch` processes up to `BATCH = 10` feeds sequentially so newly proposed topic names are passed to subsequent feeds in the same batch. Each feed calls guard + topic models in parallel (30 s timeout each). If Gemma 4 takes >10 s per feed, a 10-feed batch could approach Edge Function wall-clock limits.
   - *Mitigation:* Measure actual per-feed latency in Task 1.1 and Task 4.1. Because `tagBatch` records each feed immediately after classifying it, any partial batch makes forward progress and failed/unclaimed feeds retry on the next 10-minute tick. If p95 latency exceeds ~8 s/feed, lower `BATCH` in `supabase/functions/tagger/index.ts` (e.g., to `5`).
3. **Higher input token cost vs. Llama 3.1 8B:** Gemma 4 input tokens cost $0.10/M vs. $0.045/M for the retired model (~2.2× on input, 0.78× on output).
   - *Mitigation:* Verify observed Cloudflare neuron usage and run `ENV_FILE=.env.production pnpm cost:report --neurons <n>` in Task 4.2.
4. **Cloudflare API token scope:** A token missing `Workers AI - Read` or `Workers AI - Edit` returns `401`/`403`.
   - *Mitigation:* Verify the token in Task 1.1 before deploying to staging, and keep staging and production on separate API tokens (matching the secrets rule in `docs/archive/production.md`).
5. **CI lockfile drift after removing `workers/classify`:** CI runs `pnpm install --frozen-lockfile` (`.github/workflows/ci.yml`). Deleting `workers/classify` without updating `pnpm-lock.yaml` breaks CI.
   - *Mitigation:* Task 3.1 explicitly runs `pnpm install` and verifies `pnpm install --frozen-lockfile`.
6. **Premature deletion of the live Cloudflare Worker:** Deleting `better-rss-classify` before production `tagger` is deployed would break production cron tagging during rollout (if it were still serving).
   - *Mitigation:* Deleting the deployed Worker in Cloudflare happens last in Task 4.2, only after production `tagger` is deployed and verified.

---

## Phases & Task Cards

### Phase 1: Production Tagger Check & Model Verification
- [x] Task 1.1 — Verify production tagger status and live Cloudflare REST model behavior

### Phase 2: Expand — Add Workers AI REST Classifier & Switch Callers
- [x] Task 2.1 — Add `cloudflareClassifier` beside `workerClassifier` in `packages/server/src/classify.ts`
- [x] Task 2.2 — Switch `tagger` Edge Function, `cli/tag.ts`, and `.env.example` to `cloudflareClassifier`

### Phase 3: Contract — Remove `workers/classify` & Legacy Worker Client
- [x] Task 3.1 — Remove `workers/classify` from the repo, `package.json`, `pnpm-workspace.yaml`, and `pnpm-lock.yaml`
- [x] Task 3.2 — Remove `workerClassifier`, `asClassifyRequest`, and `asClassifyResponse` from `packages/server/src/classify.ts`
- [x] Task 3.3 — Clean up `.gitignore`, `README.md`, and `AGENTS.md`

### Phase 4: Staging Rollout, Production Rollout, Cost Report & Teardown
- [ ] Task 4.1 — Configure staging secrets, deploy staging `tagger`, and verify end-to-end tagging
- [ ] Task 4.2 — Configure production secrets, deploy production `tagger`, verify `cost:report`, and retire Cloudflare Worker

---

## Task 04-tagger-classifier-fold-plan.md · 1.1
- Goal: Confirm whether production tagging is failing on `@cf/meta/llama-3.1-8b-instruct-fp8-fast` and verify live Cloudflare Workers AI REST requests and response shapes for `@cf/meta/llama-guard-3-8b` and `@cf/google/gemma-4-26b-a4b-it` before writing code.
- Files: `docs/04-tagger-classifier-fold-plan.md` (change — record verified findings and any payload adjustments)
- Size: ~10 lines (doc note only; no code edits)
- Steps:
  1. Check production tagging health: query untagged feed count and most recent `private.feed_reviews` row (`reviewed_at`, `model`), or run a single probe against the current `CLASSIFY_URL` from `.env.production` to confirm whether `@cf/meta/llama-3.1-8b-instruct-fp8-fast` returns `410` / `5028`.
  2. In the Cloudflare dashboard, note `CLOUDFLARE_ACCOUNT_ID` and create two scoped API tokens (one for staging/local `.env`, one for production) with `Account → Workers AI → Read` and `Account → Workers AI → Edit`.
  3. Send a live `curl` POST to `https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai/run/@cf/meta/llama-guard-3-8b` with a sample `guardPrompt` payload and confirm the response shape (`result.response`).
  4. Send a live `curl` POST to `https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai/run/@cf/google/gemma-4-26b-a4b-it` with `TAGGING_SYSTEM`, a sample `taggingPrompt`, `response_format: { type: "json_schema", json_schema: TAGGING_SCHEMA }`, `chat_template_kwargs: { enable_thinking: false }`, `max_tokens: 400`, and `temperature: 0`. Measure latency and confirm whether `result.choices[0].message.content` (or `result.response`) returns valid JSON matching `{ spam, topics }`.
  5. Record the verified model ID, exact accepted `response_format` / `chat_template_kwargs` shape, and observed latency under a short note below this card (if Gemma 4 rejects `json_schema`, test `@cf/qwen/qwen3.8-27b` and update `TOPIC_MODEL` here).
- Check: Both `curl` probes return HTTP 200 with `"success": true`, a readable guard verdict, and valid topic JSON.
- Done when: Production status is known, scoped Cloudflare tokens exist, and the live Workers AI REST request/response contract is confirmed and noted in this plan.
- Out of scope: Changing source code, deploying Edge Functions, deleting the Cloudflare Worker. Don't push.
- Verified (2026-12-28):
  - Production `public.feeds`: 328 total feeds, 0 untagged (`tagged_at IS NULL AND last_success_at IS NOT NULL`), latest `tagged_at = 2026-11-28T21:49:33Z`.
  - Current `CLASSIFY_URL` (`better-rss-classify` using `@cf/meta/llama-3.1-8b-instruct-fp8-fast`) returned HTTP 200 in 863 ms (still serving despite Cloudflare's deprecation notice; proactive migration to `@cf/google/gemma-4-26b-a4b-it` proceeds as planned).
  - Scoped Cloudflare API tokens in `.env` (staging/local) and `.env.production` both returned HTTP 200 against `/ai/run/`.
  - `@cf/meta/llama-guard-3-8b`: HTTP 200 in 349 ms, 10.0 neurons (227 prompt + 3 completion tokens), `result.response = "\n\nsafe"` (parsed cleanly by `readGuard`).
  - `@cf/google/gemma-4-26b-a4b-it`: HTTP 200 in 2186 ms (~2.2 s), 5.9 neurons (380 prompt + 89 completion tokens). Accepted exact payload `{ messages, response_format: { type: 'json_schema', json_schema: TAGGING_SCHEMA }, chat_template_kwargs: { enable_thinking: false }, max_tokens: 400, temperature: 0 }`; returned schema-valid JSON string in `result.choices[0].message.content` with `finish_reason: "stop"`. Combined ~15.9 neurons/feed; ~2.2 s/feed fits `BATCH = 10` comfortably.

## Task 04-tagger-classifier-fold-plan.md · 2.1
- Goal: Add `cloudflareClassifier` and its response parsers beside the existing `workerClassifier` so callers can migrate without breaking `workers/classify` or existing tests.
- Files: `packages/server/src/classify.ts` (change), `packages/server/test/classify.test.ts` (test)
- Size: ~70 lines outside tests
- Steps:
  1. In `packages/server/src/classify.ts`, export `GUARD_MODEL` (`'@cf/meta/llama-guard-3-8b'`), `TOPIC_MODEL` (verified in Task 1.1, default `'@cf/google/gemma-4-26b-a4b-it'`), `asGuardVerdict`, and `cloudflareClassifier(accountId, apiToken)` using the typed `AiRequest` and dual-envelope `extractModelOutput` snippet above (applying any Task 1.1 payload adjustment). Keep `workerClassifier`, `asClassifyRequest`, and `asClassifyResponse` intact.
  2. In `packages/server/test/classify.test.ts`, add unit tests for `asGuardVerdict` (plain `'safe'`, `'unsafe\nS1'`, `{ safe, categories }` object, invalid values) and `cloudflareClassifier`:
     - calls both model URLs with `Authorization: Bearer <token>` and expected request bodies,
     - parses OpenAI-style `result.choices[0].message.content` JSON strings and legacy `result.response` objects,
     - throws with HTTP status and Cloudflare error code/message on non-2xx or `success: false`,
     - throws on unreadable guard or tagger output.
  3. Run typecheck, tests, and Deno check.
- Check: `pnpm -s typecheck && pnpm -s test packages/server/test/classify.test.ts packages/server/test/tagger.test.ts && pnpm -s deno:check`
- Done when: All existing and new tests pass, `workers/classify` still typechecks, and `pnpm -s deno:check` passes.
- Out of scope: Editing `tagger/index.ts`, `cli/tag.ts`, or `workers/classify`; removing `workerClassifier`. Don't push.

## Task 04-tagger-classifier-fold-plan.md · 2.2
- Goal: Switch both callers (`tagger` Edge Function and `pnpm topics:tag` CLI) and `.env.example` from `CLASSIFY_URL` / `CLASSIFY_KEY` + `workerClassifier` to `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` + `cloudflareClassifier`.
- Files: `supabase/functions/tagger/index.ts` (change), `packages/server/src/cli/tag.ts` (change), `.env.example` (change)
- Size: ~20 lines outside tests
- Steps:
  1. In `supabase/functions/tagger/index.ts`, import `cloudflareClassifier` instead of `workerClassifier`, read `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` from `Deno.env`, return HTTP 500 with `'CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required'` if either is missing, and pass `cloudflareClassifier(accountId, apiToken)` to `tagBatch`.
  2. In `packages/server/src/cli/tag.ts`, import `cloudflareClassifier` instead of `workerClassifier`, read `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` from `process.env`, update the missing-env error message, and pass `cloudflareClassifier(accountId, apiToken)` to `tagBatch`.
  3. In `.env.example`, replace `CLASSIFY_URL=` and `CLASSIFY_KEY=` with `CLOUDFLARE_ACCOUNT_ID=` and `CLOUDFLARE_API_TOKEN=`.
  4. Verify full repo typecheck, tests, and Deno check.
- Check: `pnpm -s typecheck && pnpm -s test && pnpm -s deno:check`
- Done when: `tagger` Edge Function and `cli/tag.ts` use `cloudflareClassifier` and all checks pass cleanly.
- Out of scope: Removing `workers/classify` or `workerClassifier`, deploying Edge Functions, updating `README.md`/`AGENTS.md`. Don't push.

## Task 04-tagger-classifier-fold-plan.md · 3.1
- Goal: Remove the unused `workers/classify` workspace package and its Wrangler/workerd tooling from workspace config, `typecheck`, and `pnpm-lock.yaml`.
- Files: `workers/classify/` (delete), `package.json` (change), `pnpm-workspace.yaml` (change), `pnpm-lock.yaml` (change, regenerated)
- Size: ~10 lines changed outside lockfile (plus deleting `workers/classify/`)
- Steps:
  1. Delete the `workers/classify/` directory (and empty `workers/` directory).
  2. In `package.json`, remove `&& tsc -p workers/classify` from `"typecheck"` and remove `"workerd"` from `pnpm.onlyBuiltDependencies`.
  3. In `pnpm-workspace.yaml`, remove `- workers/*`.
  4. Run `pnpm install` to regenerate `pnpm-lock.yaml` without `@better-rss/classify`, `wrangler`, `@cloudflare/workers-types`, or `workerd`, then verify `pnpm install --frozen-lockfile` succeeds.
  5. Run full typecheck, tests, and Deno check.
- Check: `pnpm install --frozen-lockfile && pnpm -s typecheck && pnpm -s test && pnpm -s deno:check`
- Done when: `workers/` is gone, `pnpm-lock.yaml` is clean under `--frozen-lockfile`, and all checks pass.
- Out of scope: Removing legacy exports from `packages/server/src/classify.ts`, editing `README.md` or `AGENTS.md`, deleting the deployed Worker in Cloudflare. Don't push.

## Task 04-tagger-classifier-fold-plan.md · 3.2
- Goal: Remove the now-unused `workerClassifier`, `asClassifyRequest`, and `asClassifyResponse` exports (and their tests) from `packages/server/src/classify.ts`.
- Files: `packages/server/src/classify.ts` (change), `packages/server/test/classify.test.ts` (test)
- Size: ~45 lines removed outside tests
- Steps:
  1. In `packages/server/src/classify.ts`, delete `workerClassifier`, `asClassifyRequest`, `asClassifyResponse`, and the now-unused `KINDS`, `isKind`, `textOrNull`, and `FeedKind` import. Keep `Classify`, `GUARD_MODEL`, `TOPIC_MODEL`, `asTaggerOutput`, `asGuardVerdict`, and `cloudflareClassifier`.
  2. In `packages/server/test/classify.test.ts`, remove the `asClassifyRequest`, `asClassifyResponse`, and `workerClassifier` describe blocks and imports. Keep `asTaggerOutput`, `asGuardVerdict`, and `cloudflareClassifier` tests.
  3. Run full typecheck, tests, and Deno check.
- Check: `pnpm -s typecheck && pnpm -s test && pnpm -s deno:check`
- Done when: `packages/server/src/classify.ts` contains only the Workers AI REST classifier and its parsers, and all checks pass.
- Out of scope: Editing `README.md`, `AGENTS.md`, `.gitignore`, or `packages/core/src/topics.ts`. Don't push.

## Task 04-tagger-classifier-fold-plan.md · 3.3
- Goal: Remove stale `workers/classify`, Wrangler, `CLASSIFY_URL`, and `CLASSIFY_KEY` references from `.gitignore`, `README.md`, and `AGENTS.md`.
- Files: `.gitignore` (change), `README.md` (change), `AGENTS.md` (change)
- Size: ~25 lines outside tests
- Steps:
  1. In `.gitignore`, remove `.dev.vars` and `.wrangler/`.
  2. In `README.md`, update the Setup paragraph to describe setting `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (`Workers AI - Read` and `Workers AI - Edit`) in `.env` instead of Wrangler deploy, remove `workers/classify` from Layout, and update the `pnpm topics:tag` line to drop "through the classify Worker".
  3. In `AGENTS.md`, remove `workers/classify` from Map, Stack, Commands (`typecheck`), Layout, and No test setup, and update Invariant 4 from "the classify Worker" to "Cloudflare Workers AI".
  4. Verify no stray `CLASSIFY_URL`, `CLASSIFY_KEY`, `workers/classify`, or `workerClassifier` references remain in active code or config, and run full checks.
- Check: `pnpm -s typecheck && pnpm -s test && pnpm -s deno:check && ! git grep -nE "CLASSIFY_URL|CLASSIFY_KEY|workers/classify|workerClassifier" -- ':!docs/' ':!pnpm-lock.yaml'`
- Done when: Docs and `.gitignore` accurately reflect direct Workers AI REST calls and all checks pass.
- Out of scope: Editing archived docs (`docs/archive/*`) or research docs (`docs/02-*`). Don't push.

## Task 04-tagger-classifier-fold-plan.md · 4.1
- Goal: Deploy the updated `tagger` Edge Function to staging with Cloudflare REST secrets and verify end-to-end feed tagging before touching production.
- Files: none in repo (operator staging rollout; tick Task 4.1 in `docs/04-tagger-classifier-fold-plan.md`)
- Size: 0 code lines
- Steps:
  1. Update local `.env.staging` with `CLOUDFLARE_ACCOUNT_ID` and the staging `CLOUDFLARE_API_TOKEN`, removing `CLASSIFY_URL` and `CLASSIFY_KEY`.
  2. Set staging Edge Function secrets: `supabase secrets set --project-ref <staging-ref> CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=...`.
  3. Deploy `tagger` to staging: `supabase functions deploy tagger --project-ref <staging-ref>`.
  4. Test the CLI against staging (`ENV_FILE=.env.staging pnpm topics:tag`) or reset one staging feed's `tagged_at` and invoke staging `/functions/v1/tagger` with staging `x-worker-key`.
  5. Confirm the response has `failed: 0` and `private.feed_reviews` records `model = '@cf/google/gemma-4-26b-a4b-it'` (or the Task 1.1 verified model) with expected topics in `public.feed_topics`.
  6. Unset old staging secrets: `supabase secrets unset --project-ref <staging-ref> CLASSIFY_URL CLASSIFY_KEY`.
- Check: Staging `POST /functions/v1/tagger` returns HTTP 200 with `failed: 0` and writes a `private.feed_reviews` row with the new `model`.
- Done when: Staging `tagger` tags feeds cleanly over Cloudflare Workers AI REST with `CLASSIFY_URL` / `CLASSIFY_KEY` removed.
- Out of scope: Production deployment, deleting the Cloudflare Worker. Don't push.

## Task 04-tagger-classifier-fold-plan.md · 4.2
- Goal: Deploy `tagger` to production, drain any untagged backlog, verify per-feed cost with `pnpm cost:report`, and retire the old Cloudflare Worker and secrets.
- Files: `docs/03-scope.md` (tick Phase 1 items), `docs/04-tagger-classifier-fold-plan.md` (tick Task 4.2)
- Size: 2 checkbox ticks
- Steps:
  1. Update local `.env.production` with `CLOUDFLARE_ACCOUNT_ID` and the production `CLOUDFLARE_API_TOKEN`, removing `CLASSIFY_URL` and `CLASSIFY_KEY`.
  2. Set production Edge Function secrets: `supabase secrets set CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=...`.
  3. Deploy `tagger` to production: `supabase functions deploy tagger`.
  4. Drain any untagged backlog from the deprecated-model outage with `ENV_FILE=.env.production pnpm topics:tag` and confirm `failed: 0` and expected `private.feed_reviews` + `public.feed_topics` rows.
  5. Wait for or trigger one scheduled pg_cron `tagger` tick and verify zero errors in Supabase Edge Function logs.
  6. Read observed Workers AI neuron usage from the Cloudflare dashboard and run `ENV_FILE=.env.production pnpm cost:report --neurons <observed_30d_neurons>` to confirm monthly cost and cost per 1,000 feeds.
  7. Unset old production secrets (`supabase secrets unset CLASSIFY_URL CLASSIFY_KEY`) and delete the `better-rss-classify` Worker in Cloudflare Dashboard → Workers & Pages.
  8. Tick both Phase 1 items in `docs/03-scope.md` and Task 4.2 in this plan.
- Check: `ENV_FILE=.env.production pnpm cost:report --neurons <observed_30d_neurons>` completes, production `tagger` logs are clean with `CLASSIFY_URL`/`CLASSIFY_KEY` unset, and `better-rss-classify` no longer exists in Cloudflare.
- Done when: Production feeds are reliably tagged directly via Workers AI REST, costs are verified, old secrets and the Cloudflare Worker are retired, and Phase 1 is ticked in `docs/03-scope.md`.
- Out of scope: Phase 2 surface cuts or mobile changes. Don't push.
