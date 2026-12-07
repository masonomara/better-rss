# Phase 3 review

- [x] 1. Export OPML button did nothing — `apps/mobile/src/data/opml.ts` exportOpml (add try/catch + Alert.alert), `apps/mobile/__tests__/opml-export-setup.test.ts` (3 tests: basic share, grouped XML, error handling), run test
- 5. Some of the in-app reading/articles just simply are not showing up or taking forever to load
- 6. The feed pages should have a link to the proper websites
- 7. The article card type is not at all reflective of the user's customizations, make sure the type aligns with the rest of the app
- [x] 8. Discuss the 6 themes (Original, Quiet, Paper, Bold, Calm, Focus) per appearance mode, full Apple Books Aa panel (font, bold, line/char/word spacing, margins, justification, per-theme customization), all 4 appearance modes including Match Surroundings, universal application across the app. See `docs/09-colors-and-themes-research.md` for decisions, rejected options, and open questions.
