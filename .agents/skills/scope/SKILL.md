---
name: scope
description: >-
  Proposes phased features and the first public release line in docs/03-scope.md (or the next NN-scope.md).
  Use only when explicitly invoked with /scope.
---
Read `docs/01-goal.md` and the latest research doc (`docs/02-research.md` if present, otherwise the `docs/02-*-research.md` docs), including my notes. Taking into account any extra notes in the user's message, write `docs/03-scope.md` (or the next unused `NN-scope.md` for a later release): the feature list in phases, in build order. Use this structure:

# Scope

## Phase 1: <name>
Delivers: <what users can do at the end of this phase>

- [ ] **<Feature>**: <what it does>
  - Depends on: <features, or none>
  - Size: S / M / L
  - First release: yes / no

(repeat for each phase)

---
**First public release line**: <why the product meets First Release in 01-goal.md here>
---

Place the release line where the product first meets First Release in `01-goal.md`, with later phases below it. Mark features that share no files or dependencies as "independent". Don't plan implementation yet.
