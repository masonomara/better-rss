# apps/web

The website at betterrss.app. Plain HTML and one stylesheet. No build step.

- `index.html`: the landing page.
- `rss/`: what RSS is. The app links here.
- `privacy/`, `terms/`: linked from the app.
- `delete/`: how to delete an account.
- `contact/`: for site owners. The feed fetcher's User-Agent points here.

Each page is `<folder>/index.html`, so the URL has no `.html`. To preview, serve the folder:

```sh
npx serve apps/web
```

Change a URL only if you also change what links to it: the app (`WEB_URL` in `apps/mobile/src/lib/config.ts`) and the User-Agent in `packages/feeds/src/safe-fetch.ts`.
