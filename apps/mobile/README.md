# apps/mobile

The app. React Native, iOS first.

## Run it

```sh
pnpm start          # Metro
pnpm ios            # build and open in the simulator
```

Debug builds talk to a local Supabase (`supabase start`) and show a grey LOCAL badge. The dev menu (Cmd+D) switches to production, shown by a red PROD badge, and back. Switching signs out and clears cached data. After `supabase db reset`, use "Reset local app data" from the same menu. Release builds always use production. The switch lives in `src/lib/backend.ts`.

## How it works

Screens read and write through hooks in `src/data`, one file per feature. Each hook is a React Query query or mutation. The cache is saved to disk, so the app opens with what it last showed. Mutations update the cache first and the server second.

Every user has an account. On first launch the app signs in as a guest. Signing in with Apple, Google or an email code later keeps the guest's follows.

## Where things are

- `src/screens`: one file per screen. Routes are in `src/navigation.tsx`.
- `src/components`: pieces shared by screens.
- `src/data`: hooks that read and write the server.
- `src/lib`: everything else. Pure rules (`podcast-rules`, `prefs-rules`, `timeline-order`) and app services (`session`, `player`, `analytics`).
- `src/theme`: colors, type and sizes.
- `specs`: native module interfaces. Codegen reads them. iOS implements them in `ios/BetterRSS/RCTNative*.mm`. Run `pod install` after changing one.
- `test`: fakes for native modules, used by the player and session tests.

The server's request and response types come from `@better-rss/feeds/api.ts`. Change them there and typecheck shows what breaks.

## Tests

Tests sit beside their files as `*.test.ts` and run with `pnpm test` from the repo root. They cover logic, not rendering.
