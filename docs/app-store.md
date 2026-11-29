# App Store submission: Better RSS 1.0

Everything to paste into App Store Connect. Drafts are from `06-phase-3-plan.md` §18; change anything before you submit.

## Version

1.0.0 (build number is the timestamp from `scripts/testflight.sh`). Release: **Manually release this version**; **Phased release for automatic updates: on**.

## Listing

| Field | Text |
|---|---|
| Name | Better RSS |
| Subtitle (30) | A calm RSS reader |
| Promotional text | Follow any site. Read in one quiet, chronological timeline. No algorithm, no unread counts. |
| Description | Better RSS is a calm reader for the open web. Search for a site or paste a link, follow what you like, and read everything in one chronological timeline. Articles open in a clean reader with your choice of font, size and theme. Bookmark for later, even offline. No algorithm decides what you see, and there are no unread counts to clear. Bring your feeds with OPML, or start from what other readers follow. |
| Keywords (100) | rss,reader,feed,news,blogs,atom,opml,newsletter,youtube,podcast,chronological,calm |
| Category | News (secondary: Productivity) |
| Support URL | https://betterrss.app/contact |
| Marketing URL | https://betterrss.app |
| Privacy policy URL | https://betterrss.app/privacy |
| Copyright | 2026 Mason O'Mara |

## Screenshots (6.9" iPhone, light mode, real feeds)

1. Feed (the timeline with "You left off here")
2. Reader with the Aa sheet open
3. Explore
4. A feed page
5. Library

## Age rating

Answer **Yes** to "Unrestricted Web Access" (the app shows third-party web content and has an in-app browser) and accept the rating Apple assigns. Don't try to lower it; a mismatched rating is a common rejection.

## App Privacy

No tracking: no ATT prompt, no third-party advertising, no data brokers.

| Data type | Collected | Linked to user | Used for tracking | Purpose |
|---|---|---|---|---|
| Contact Info: Email Address | Yes (accounts) | Yes | No | App Functionality |
| Contact Info: Name | Yes (nickname; the Apple or Google name on first sign-in) | Yes | No | App Functionality |
| Identifiers: User ID | Yes | Yes | No | App Functionality, Analytics |
| Usage Data: Product Interaction | Yes (PostHog events) | Yes | No | Analytics |
| Diagnostics: Crash Data | Yes (`$exception`) | Yes | No | App Functionality |
| User Content: Other User Content | Yes (follows, bookmarks, likes, tags, collections, text settings, reading position) | Yes | No | App Functionality |

An avatar URL from Apple or Google is part of Name and User ID, not Photos.

## Review Notes

> Better RSS works without an account: every feature (Explore, follow, read, bookmark, like, Aa settings, OPML import) is available as a guest from the first launch.
>
> To test accounts, tap the avatar (top left) → Continue → Continue with Apple, using the reviewer's own Apple ID. Email sign-in sends a 6-digit code to the address you type, so a demo email account would not work for review; Sign in with Apple does.
>
> Explore shows only feeds that passed an automated content check and have followers. Any site can still be followed by pasting its address.
>
> Delete account: Profile → Delete account (revokes the Apple token and removes all data).

App Review's "Sign-in required" box: leave it **off**. Demo account: "Not required: the app works without an account; sign up with Apple to test accounts."

## Export compliance

`ITSAppUsesNonExemptEncryption` is `NO` in `Info.plist` (HTTPS only), so uploads skip the export question.
