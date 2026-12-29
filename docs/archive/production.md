# Production and staging

Two Supabase projects (Phase 3 D21):

| | Production | Staging |
|---|---|---|
| Project | `better-rss` (`seccglhfnotgwyoztdsh`), Pro plan | `better-rss-staging` (to create, task 0.3), Free plan |
| Env file | `.env.production` (`.env.hosted` is a symlink for Phase 3) | `.env.staging` |
| App builds | Release builds | Debug builds, once `staging` in `apps/mobile/src/lib/config.ts` has a URL and key |
| Data | Real users | Seeded catalog, test accounts |

## The rule

1. Every schema change and every function deploy goes to staging first.
2. Production gets the same migrations only at release: `supabase db push --dry-run` against production, read it, then push.
3. No ad-hoc SQL on production. Admin work uses the snippets in `supabase/admin/*.sql`.
4. Old app builds must keep working after a production migration (append columns, keep argument lists compatible, keep grants).

## Secrets inventory

Where each secret lives, who rotates it, and when it expires. Never the values.

| Secret | Lives in | Used by | Rotate | Expires |
|---|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase (built in), `.env.production`, `.env.staging` | Edge Functions, CLI scripts | Supabase dashboard → API keys | no |
| `WORKER_KEY` | Edge Function secrets | `worker`, `tagger`, `importer` (checked against `x-worker-key`) | `supabase secrets set`, then the Vault entry below | no |
| `worker_key` | Vault | pg_cron jobs (`feed-worker`, `tag-feeds`, `import-feeds`) | `vault.update_secret` with the new `WORKER_KEY` | no |
| `project_url` | Vault | pg_cron jobs | only if the project URL changes | no |
| `CLASSIFY_URL`, `CLASSIFY_KEY` | Edge Function secrets (Supabase), Worker secret `CLASSIFY_KEY` (Cloudflare) | `tagger` → `workers/classify` | `wrangler secret put CLASSIFY_KEY` and `supabase secrets set` together | no |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_CLIENT_ID`, `APPLE_PRIVATE_KEY` | Edge Function secrets | `apple-token`, `delete-account` (token revocation) | Apple Developer → Keys | the key doesn't; the client secret JWT in Auth → Apple does (about 2027-05-22) |
| Apple refresh tokens | Vault, one per user | `delete-account` | — | revoked at deletion |
| Google OAuth clients (web and iOS) | Google Cloud, Supabase Auth → Google, `config.ts` | sign-in | Google Cloud console | no |
| SMTP credentials | Supabase Auth → SMTP | auth emails (codes) | the email provider | provider policy |
| `YOUTUBE_API_KEY` | Edge Function secrets | `worker` (durations) | Google Cloud console; restrict to YouTube Data API v3 | no |
| PostHog project key | `config.ts` (public by design) | analytics | PostHog | no |
| Cloudflare API token | `wrangler login` on the laptop | Worker deploys | Cloudflare dashboard | per token |

Staging gets its own `WORKER_KEY`, `CLASSIFY_KEY` and Vault entries. It never shares a secret with production.
