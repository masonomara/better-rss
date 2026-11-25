# Alpha notes

Started when the TestFlight build reached the first tester. One line per entry: the date, what you expected, what happened.

**Phase 1 tagged early (2026-11-25).** The owner waived the remaining exit time (worker week, two weeks of daily use) and the 7.6 PostHog review to tag `phase-1`. The PostHog review below is still owed.

Phase 1 exit test (waived): two weeks of daily use on build 202611242332 (`03-phase-1-plan.md` 12.3), started 2026-11-25. If item 1 happens again, the two weeks restart.

## URLs that failed in the URL box

| Date | URL | What the app showed |
|---|---|---|

## Friction

### Triage (2026-11-24)

| # | Item | Where it goes |
|---|---|---|
| 1 | Signing in doesn't survive a weak connection | **Now**: `04-phase-1-polish.md` §1 |
| 2 | Pasting a feed URL doesn't add the feed | **Now**: `04-phase-1-polish.md` §2 |
| 3 | A new feed posts about six things "just now" | **Now**: `04-phase-1-polish.md` §3 |
| 4 | One search box, standard keyboard | Split: the keyboard **now** (`04-phase-1-polish.md` §4); the dual search moves to **Phase 2** Search (`phase-2-carryover.md`) |
| 5 | One follow replaces the default content | **Now**: `04-phase-1-polish.md` §5 |
| 6 | Tapping "Feed" scrolls to the top | **Now**: `04-phase-1-polish.md` §6 |
| 7 | Pressed feedback | **Now**: `04-phase-1-polish.md` §7 |
| 8 | Hint where a tap will go | Split: the reader-or-browser hint **now** (`04-phase-1-polish.md` §8); the author/time/info hint moves to **Phase 2** with the "…" menu (`phase-2-carryover.md`) |
| 9 | Left-aligned controls with a "…" menu | **Phase 2**: moved to `phase-2-carryover.md` |
| 10 | Rework the Library | **Phase 2**: moved to `phase-2-carryover.md` |
| 11 | The bookmark sheet | **Phase 2**: moved to `phase-2-carryover.md` |

Status (2026-11-25): items 1, 2, 3, 4 (keyboard), 5, 6, 7 and 8 (reader or browser hint) are **done** in build 202611242332, accepted on the phone. Items 4 and 8 have other halves in Phase 2 (`phase-2-carryover.md`). The PostHog review (24 hours after release) is still to do.

### Bugs

**1. Signing in doesn't survive a weak connection** · Now, polish §1

I signed in, then went somewhere with poor internet. When I came back to a low-connectivity area, my account was gone: no subscriptions, and the app was back on the default feed.

- Change: A network failure must never sign the user out or reset them to guest. If a session refresh fails because the connection is weak, keep the session and the cached data, and retry when the connection returns. Sign out only on an explicit log out, or when the server rejects the session as invalid.
- Done when: Sign in, follow feeds, turn on airplane mode or a slow network, restart the app, and you're still signed in with your subscriptions intact.

**2. Pasting a feed URL doesn't add the feed** · Now, polish §2

I typed https://www.sciencealert.com/feed on my browser and got the result in docs/IMG_0843.PNG.

- Change: When the input is a working RSS or Atom URL, the app recognises it and adds the feed automatically, with no extra step.
- Done when: Pasting https://www.sciencealert.com/feed on browser redirects you to the Better RSS app and is ready to follow the feed.

**3. A new feed posts about six things "just now"** · Now, polish §3

After adding a new blog, roughly six of its articles showed up as posted "just now".

- Change: Show each article's real publish date, and place a new feed's older articles in the timeline by that date. Don't use the time of first fetch as the publish time. If an article has no date, don't label it "just now".
- Done when: Adding a blog shows its articles with their actual ages ("3d", "2w") in the right places in the timeline.

### Search and adding feeds

**4. Replace "Paste a Link" with one search box, on the standard keyboard** · Keyboard now (polish §4); dual search in Phase 2

I didn't like the .com keyboard when typing into the "Paste a Link" input. Simple point: I don't like the .com keyboard.

- Change (now): Use the standard keyboard (no .com key), with auto-capitalisation and autocorrect off.
- Done when: The .com keyboard never appears.
- The dual search (existing feeds plus URLs in one input) moved to `phase-2-carryover.md`.

### Timeline

**5. One follow replaces the default content** · Now, polish §5

It currently takes three subscriptions to remove the default content.

- Change: After the first follow, the timeline shows only followed feeds.

**6. Tapping "Feed" scrolls to the top** · Now, polish §6

- Change: When I tap the Feed tab while already on it, return me to the top of the timeline.

### Article card

**7. Show feedback when something is pressed** · Now, polish §7

There needs to be an indication when an article card is pressed, and a visual indication whenever anything is clicked.

- Change: Every tappable element gives visible pressed feedback: article cards, buttons, chips, rows and tabs.

**8. Hint where a tap will go** · Reader-or-browser hint now (polish §8); the rest in Phase 2

- Change (now): Add a small, subtle indicator showing whether an article opens in reader view or in a browser tab.
- Done when: You can tell before tapping whether you'll land in the reader or on the web.
- The indicator for tapping the author, time or article information moved to `phase-2-carryover.md` with item 9.

**9. Left-aligned controls with a "…" menu** · Moved to `phase-2-carryover.md`

### Library and saving

**10. Rework the Library** · Moved to `phase-2-carryover.md`

**11. The bookmark sheet** · Moved to `phase-2-carryover.md`


## Friends

## PostHog review

**Pending.** Not done at the `phase-1` tag (2026-11-25); to be added later (polish task 7.6).

`add_feed_attempt` results by `input_kind`, and a check that no event property holds a title or a URL.
