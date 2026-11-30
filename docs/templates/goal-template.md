# [Project Name] Goal

<!-- Specific beats long. Delete bonus sections that don't apply. Anything unknown goes under Open Questions, not into a guess. -->

## Project Context (core)

What is this, who is it for, and what problem does it solve? What exists today, and what's broken or missing? What must the app do?

> _Example: A lightweight tool for restaurant managers to track daily inventory. Today it's a shared spreadsheet that breaks when several people edit at once. The app lets staff log counts per item, flags items below a threshold, and gives managers a daily summary._

## Non-Goals (core)

What this project deliberately won't do, even where it seems natural. Treat this as the scope fence.

> _Example:_
> _- No ordering or supplier integration_
> _- No email notifications; managers check the dashboard_
> _- One organization only; no multi-tenant support_

## User Roles (core)

Each type of user: how they sign in, what they can and cannot do, what they're supposed to do, and the account fields that matter (email, display name, avatar).

> _Example:_
> _- **Admin**: created manually; creates, edits, and archives items; sees all inventory logs; cannot delete other admins._
> _- **Staff**: signs up with email and password; logs counts for their assigned location; cannot edit item definitions or see other locations._

## User Flows (core)

Step-by-step sequences from what brings the user in to the outcome: what changed in the data or the UI. Cover every key use case, and give each flow its main failure path.

> _Example: Staff logs an inventory count_
> _1. Staff opens the app and lands on their location's inventory list._
> _2. Staff taps an item to open the count form._
> _3. Staff enters the quantity and optionally a note._
> _4. Staff taps Submit: the count is saved, and the row shows the new quantity and timestamp._
> _5. If the quantity is below threshold, the row is flagged red._
> _Failure: the device is offline on submit, so the form keeps the entry and shows "Not saved, retry"._

## Screens (core)

Every screen with its route, the data it shows, and the actions it offers. Describe non-obvious inputs and their constraints.

> _Example:_
> _- **`/` Inventory List**: items for the user's location, sorted by category. Each row: name, quantity, threshold, last updated, flag. Tapping a row opens the count form. Managers see a location switcher._
> _- **`/items/[id]` Count Entry**: item name and current count at top; quantity input; optional note; Submit; Cancel returns without saving._
>
> _Field constraints:_
> _- Quantity: integer, 0–9999_
> _- Note: optional, max 280 characters_
> _- Location: single select from the locations table_

## Key Mutations (core)

Every important write: create, update, or delete. Mark any that touch several tables or must succeed or fail together.

> _Example:_
> _- Create count (staff submits a quantity)_
> _- Update threshold (admin changes the low-stock level)_
> _- Create item (admin)_
> _- Archive item (admin; keeps historical counts). Must be atomic: the item and its open flags change together._

## Success State (core)

3–5 checks that prove the app works. Each one says what to do, what you should see, and where to look. Every plan copies these as its finish line.

> _Example:_
> _- [ ] Staff submits a count: the row shows the new quantity and timestamp, and a new row appears in `inventory_counts`._
> _- [ ] An item below threshold is flagged red and stays flagged after a refresh._
> _- [ ] Admin archives an item: it leaves the list, and its past counts remain, marked archived._

## First Release (core)

Which flows and screens must work before strangers use the app, and what can wait.

> _Example: The staff count flow, the inventory list, and admin item editing ship first. The daily summary and location switcher can follow._

## Stack and Conventions (core)

Languages, frameworks, database, auth, hosting, and conventions to follow. Say which choices are fixed and which are open to recommendation.

> _Example: Expo and TypeScript; Supabase for Postgres, auth, and storage; builds through EAS. Writes that touch several tables are Postgres functions called through RPC. Fixed: Supabase. Open: state management._

## Experience Principles (bonus)

What good UX, DX, and AX mean for this project, in terms you could check. For UI, name the patterns to avoid.

> _Example:_
> _- UX: logging a count takes under 10 seconds, one-handed, on a phone._
> _- DX: one command runs the app locally; no setup beyond copying `.env.example`._
> _- AX: each module has one job, and its folder has a short README an agent reads first._
> _- Avoid: cream backgrounds, pill-shaped buttons, numbered section labels._

## Business Rules (bonus)

Invariants and edge cases the system must enforce: things that would be bugs if violated.

> _Example:_
> _- A staff member submits at most one count per item per shift_
> _- Quantity cannot be negative_
> _- Deleting an item archives it, so historical counts survive_

## Constraints (bonus)

Hard technical or operational limits.

> _Example:_
> _- Must work on mobile; staff use phones on the floor_
> _- Must stay usable on a weak connection_

## Sample Data (bonus)

Representative rows showing what real data looks like and how it's normalized. Used for seeding and for checking the schema.

> _Example:_
> _- Item: `{ name: "Olive Oil (1L)", category: "Dry Goods", unit: "bottles", threshold: 5 }`_
> _- Count: `{ item_id: ..., quantity: 3, note: "found two in back storage", submitted_by: ..., submitted_at: "2024-01-15T14:32:00Z" }`_

## Algorithm (bonus)

Any non-trivial calculation (scoring, ranking, matching, pricing), described precisely enough to test.

> _Example:_
> _- ELO update: K=32; expected score = 1 / (1 + 10^((opponent_rating - player_rating) / 400))_

## Third-Party Integrations (bonus)

Each external service, what the app uses it for, and what happens when it's down.

> _Example:_
> _- Resend for low-stock emails to managers; if it fails, the alert still shows on the dashboard_
> _- Cloudinary for item photos; if it fails, items show a placeholder_

## Open Questions (core)

Anything undecided or unknown. Add to this list instead of guessing; each item says what it blocks.

> _Example:_
> _- [ ] Can a staff member belong to two locations? Blocks: User Roles, schema._
