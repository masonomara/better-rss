# Legal review

Take these to a media or internet lawyer (task P2). I'm not a lawyer and neither is the plan; each answer below gets written down and acted on before release.

| # | Question | Answer | Action |
|---|---|---|---|
| 1 | Extraction and caching. Fetching a public article when a reader opens it, storing a readable copy for up to 30 days, showing it in the app with a link to the source: acceptable in the US (fair use, the RSS context, an opt-out)? In the EU and UK (press publishers' right, Art. 15 DSM Directive)? What cache window and attribution do you recommend? | | |
| 2 | Offline copies kept on the reader's phone while the article is bookmarked | | |
| 3 | Publisher opt-out: is "email us and your site opens in the browser" enough, or should the app honour `robots.txt`, `noarchive` or `X-Robots-Tag` automatically? (Automatic is cheap: `article` can read the header and write a `browser` site rule.) | | |
| 4 | DMCA: register an agent with the US Copyright Office and publish a takedown address on `/contact`? | | |
| 5 | Feed images and titles shown in Explore and on cards | | |
| 6 | Privacy policy and terms as updated in plan §18.3: GDPR and CCPA basics for a free app with accounts, analytics and crash data; an EU representative if needed | | |
| 7 | AI tagging of publishers' content by Cloudflare Workers AI: any disclosure needed? | | |
| 8 | Trademark: "Better RSS" as an app name | | |

Send them the current `/privacy`, `/terms` and `/contact` (`apps/web/app`), and `docs/06-phase-3-plan.md` §23.
