# Phase 3 review

- 1. Export OPML button did nothing
- 5. Some of the in-app reading/articles just simply are not showing up or taking forever to load
- 6. The feed pages should have a link to the proper websites
  - Files: `apps/mobile/src/components/FeedHeader.tsx`
  - Check: `pnpm typecheck` ✓, visual check on FeedPage screen (link visible when `site_url` exists) ✓
- 7. The article card type is not at all reflective of the user's customizations, make sure the type aligns with the rest of the app
- 8. There should be 6 color options for light mode: Original, Quiet, Paper, Bold, Calm, and Focus, and then 6 for dark mode. The customizations should match Apple Books perfectly
