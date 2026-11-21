# Spike C: guest to Apple/Google linking

Status: **code complete, matrix not run.** The scenarios need a hosted Supabase project (P3), Apple and Google credentials (P4, P5) and a physical iPhone, none of which exist yet. No result below is a guess; unrun rows say so.

## Answered without a device

**C.6, does supabase-js support ID-token linking?** Yes. `@supabase/supabase-js` 2.119.2 (auth-js) declares an overload `linkIdentity(credentials: SignInWithIdTokenCredentials): Promise<AuthTokenResponse>`. Its implementation (`GoTrueClient.linkIdentityIdToken`) posts to `/token?grant_type=id_token` with `link_identity: true` and the **guest's own access token** as the JWT. The credentials are the same `{ provider, token, nonce?, access_token? }` shape as `signInWithIdToken`.

Practical notes from reading the library and the installed packages:

- Pass an inline object literal to `linkIdentity`. A variable of that shape matches the first (OAuth) overload and types the result wrongly.
- The Apple library hashes the nonce itself, so the **raw** nonce goes to both Apple and Supabase.
- `fullName` and `email` arrive only on the first Apple authorization, so the client reads them when it first gets the credential (`appleCredential()`).
- Revoking Apple tokens at account deletion needs a refresh token. `supabase/functions/apple-token` exchanges the single-use authorization code for one and stores it through `store_apple_refresh_token` (Vault). `_shared/apple.ts` also exports `revokeRefreshToken` for the Phase 2 delete-account function.

## What exists

| Piece | Where | State |
|---|---|---|
| Merge by single-use token | `supabase/schemas/40_guest.sql` | 10 database tests pass |
| Client with MMKV session storage, `ensureGuest()` | `apps/mobile/src/lib/supabase.ts` | typechecks, not run |
| Apple and Google credentials | `apps/mobile/src/spike/credentials.ts` | typechecks, not run |
| `linkToGuest`, `signInAndMerge`, email link, `sendAppleCode` | `apps/mobile/src/spike/link.ts` | typechecks, not run |
| Test screen, one button per row | `apps/mobile/src/spike/SpikeScreen.tsx` | typechecks, not run |
| Apple code exchange function | `supabase/functions/apple-token` | passes `deno check`, not deployed |
| iOS project | bundle id `com.masonomara.betterrss`, Sign in with Apple entitlement | pods install, simulator build attempted |

Still to configure by hand once credentials exist: the Google reversed-client-ID URL scheme and `GIDClientID` in `Info.plist`, the Apple secrets for `apple-token` (`APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_CLIENT_ID`, `APPLE_PRIVATE_KEY`), and the real values in `apps/mobile/src/lib/config.ts`.

## Test matrix

| # | Scenario | Expected | Result |
|---|---|---|---|
| 1 | Launch, `ensureGuest()`, follow 2 feeds | `is_anonymous = true`, 2 follows | not run |
| 2 | Guest links a new Apple ID | same user id, `is_anonymous = false` after refresh, follows intact | not run |
| 3 | Guest links a new Google account | as 2 | not run |
| 4 | Guest links an Apple ID already on an account | link fails with "identity already linked", then sign-in + `merge_guest` moves follows and removes the guest | not run |
| 5 | Same for Google | as 4 | not run |
| 6 | Guest links email, verifies, sets a password | same user id | not run |
| 7 | Apple sign-up, `apple-token` exchange, Vault, revoke | 204, then 200 from `/auth/revoke` | not run |
| 8 | Kill the app between minting the token and signing in | token expires, guest untouched, retry works | not run (token expiry and single use are covered by database tests) |
| 9 | Second device on the same account | sees the merged follows | not run |
| 10 | Rapid anonymous sign-ins from one IP | rate limited | not run |

## Decision

**Open.** Use this rule once rows 2 to 5 have run:

- Rows 2 and 3 work: sign-up links the guest's id and `merge_guest` handles only "log into an existing account" (rows 4 and 5).
- Row 2 or 3 fails or is unreliable: sign-up always signs in natively and runs `merge_guest`. That flow is already tested; the cost is that the user id changes at sign-up, so PostHog needs an `alias` call in Phase 1.

The merge path is the safe default and is built, so nothing blocks Phase 1 work on the app's guest session.
