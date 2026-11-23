# Spike C: guest to Apple/Google linking

Status: **rows 1 to 5 and 7 run on a physical iPhone against the hosted project; rows 6, 8, 9 and 10 not run.** No result below is a guess; unrun rows say so.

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
| 1 | Launch, `ensureGuest()`, follow 2 feeds | `is_anonymous = true`, 2 follows | **pass.** Guest `5a20929e…`, `anonymous=true`, 2 follows |
| 2 | Guest links a new Apple ID | same user id, `is_anonymous = false` after refresh, follows intact | **pass.** Same id `5a20929e…`, `anonymous=false`, 2 follows intact. First attempts failed with "Provider is not enabled" until the hosted dashboard toggle was on |
| 3 | Guest links a new Google account | as 2 | **pass, with a caveat.** Linked to the same id. The account was already non-anonymous (Apple linked first), so a pure guest-to-Google link is untested. Needed **Skip nonce checks** on: the iOS SDK puts a nonce in the ID token that the app cannot pass to Supabase |
| 4 | Guest links an Apple ID already on an account | link fails with "identity already linked", then sign-in + `merge_guest` moves follows and removes the guest | **pass.** Link failed with `AuthApiError: Identity is already linked to another user`. Sign-in landed on the existing account and `merge_guest` returned `moved: 0` because the account already followed the same 2 feeds (the test button always picks the first two). Database check: guest deleted, 1 user left, account still at 2 follows. Moving follows is covered by `guest.test.ts` |
| 5 | Same for Google | as 4 | **pass.** Same error text and outcome as row 4 |
| 6 | Guest links email, verifies, sets a password | same user id | not run |
| 7 | Apple sign-up, `apple-token` exchange, Vault, revoke | 204, then 200 from `/auth/revoke` | **pass.** Exchange stored a refresh token in Vault for the user. `read_apple_refresh_token` plus Apple `/auth/revoke` returned 200 (a repeat call also returns 200) |
| 8 | Kill the app between minting the token and signing in | token expires, guest untouched, retry works | not run (token expiry and single use are covered by database tests) |
| 9 | Second device on the same account | sees the merged follows | not run |
| 10 | Rapid anonymous sign-ins from one IP | rate limited | not run |

## Decision

**Link at sign-up; `merge_guest` only for logging into an existing account.** Rows 2 and 3 keep the guest's user id, and rows 4 and 5 show the failure is clean and the merge path handles it. The user id does not change at sign-up, so PostHog needs no `alias` call.

The client branches on the "Identity is already linked to another user" auth error message; the error `code` was not captured. Capture it when Phase 2 builds the real flow.

Open: a fresh guest linking straight to Google (row 3 ran on an account that already had Apple). It uses the same `linkIdentity` code path as Apple, which is proven.
