---
name: research-bug
description: >-
  Traces every code and deployed-state path causing a bug symptom and writes findings to a new research doc without editing code.
  Use only when explicitly invoked with /research-bug.
---
Investigate the bug symptom specified in the user's message.

Find out why. Trace the flow responsible end to end, including every code path that can produce this behavior, retries, and concurrent paths. Look for every cause, not just the first.

Before blaming code, check deployed state: is every migration, server function, and config change the code depends on actually deployed to the target environment, and does the server return the fields the code expects? Use the project's own commands for this (for Supabase, `supabase migration list --remote` and `pnpm worker:status --prod --days 1`).

You're done when every path that can produce the symptom has been traced. Write `docs/02-<bug>-research.md` using a short name for the bug. List each confirmed bug as a numbered item with file:line, the sequence of events that triggers it, and a proposed fix. Then list suspected issues you couldn't confirm, marked unconfirmed. Don't change code.
