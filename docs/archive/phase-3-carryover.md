# Carry-over to Phase 3

From the Phase 2 beta notes. Each item was decided in `docs/beta-notes.md` review on 2026-11-28.

## Product

- [x] Collections: let the user pick an icon and a colour for each one. *(Done in Phase 3 (D27, `CollectionEditScreen`))* Needs `icon` and `color` columns on `collections`, an edit sheet and a picker, and an update to `merge_guest` and its test. Phase 2 shows one folder icon for every collection.
- [x] Log in and sign up: rebuild the flow from scratch. *(Done in Phase 3 (D28): one passwordless screen)* Phase 2 only gave the two screens different headings, put Apple and Google first, and cross-linked them. Decide the shape from the exit-measure drop-off (guests who sign up). The likely direction is one email-first screen with "Continue with Apple, Google or email".
- [x] Pulled-forward dates: *(Done in Phase 3 (D26): the reader shows "Updated" when the publisher date is more than an hour after we first saw it)* BBC News and The Guardian re-stamp `published_at` when a story is updated, so the reader's date and `sort_at` disagree. Phase 2 shows the card age from `sort_at`. Decide whether the reader should show the publisher's date, the first-seen date, or both.

## Carried from Phase 2

- [x] Drop the `public.favorites` compatibility view once every tester is on a Phase 2 build (plan Z.5).
