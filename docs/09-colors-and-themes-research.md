# Colors and themes — research

**Item 8:** `docs/08-phase-3-review.md` — "There should be 6 color options for light mode: Original, Quiet, Paper, Bold, Calm, and Focus, and then 6 for dark mode. The customizations should match Apple Books perfectly."

**Scope:** Complete replacement of the existing 4-theme system (White, Paper, Grey, Night) with the full Apple Books iOS 16+ reading panel, applied universally across the entire app.

## Decisions

### D1: Six themes, not four

The existing 4 themes (White, Paper, Grey, Night, defined in `apps/mobile/src/theme/tokens.ts`) are replaced with the 6 themes from Apple Books iOS 16+:

| Theme | Light (bg → fg) | Dark (bg → fg) |
|-------|-----------------|-----------------|
| Original | white → black | black → white |
| Quiet | charcoal → silver | silver → charcoal |
| Paper | off-white → black | black → off-white |
| Bold | white → black (heavier weight) | black → white (heavier weight) |
| Calm | sepia → brown | dark brown → sepia |
| Focus | ivory → black | black → ivory |

Each theme has both a light and dark variant. The 4 themes are **replaced**, not added to.

### D2: Four appearance modes — all in

Light, Dark, Match Device, and **Match Surroundings** (uses the front-facing ambient light sensor to switch between light and dark). Match Surroundings was added in iOS 17. Apple Books exposes these via a separate brightness-icon control, independent of the 6 theme swatches.

### D3: Full Apple Books panel (minus three features)

The Aa sheet (Themes & Settings) includes:

- **Font size** — the A/A buttons (15 steps, ~6pt to ~36pt)
- **Font face** — 15 options: San Francisco, Athelas, Canela, Charter, Georgia, Iowan Old Style, Palatino, Proxima Nova, Publico, New York, Seravek, Times New Roman, plus "Original" (publisher's font). All iOS system fonts; none bundled.
- **Bold Text** toggle
- **Line spacing** — 0.85x to 2.5x slider
- **Character spacing** — −10% to +10% slider
- **Word spacing** — −20% to +20% slider
- **Margins** — −10% to +10% slider
- **Text justification** — toggle
- **Per-theme customization** — every setting above can be customized per theme (tap Customize on a theme) and reset individually

Three features explicitly excluded: page/scroll mode selector, double-column layout, brightness slider.

### D4: Universal application

The theme applies to the entire app (reader + library + catalog + everywhere), not just reading views. This is confirmed from discussion.

### D5: Per-theme overrides with reset

Apple Books lets you customize each of the 6 themes independently (pick a different font for Bold than you use on Calm), save those overrides, and reset back to the theme's defaults. This applies to every customization listed in D3.

### D6: Default on first launch

Original theme + Light appearance (matching Apple Books default on first open).

### D7: Discard existing 4-theme work

The current `apps/mobile/src/theme/tokens.ts` defines 4 themes (white, paper, grey, night) with a fixed accent color scheme (#D9480F orange). This is replaced entirely. The stub import `@better-rss/core/prefs.ts` (referenced by `useTheme.ts`) and its `activeTheme()` function do not yet exist and will be built fresh as part of this work.

## Options rejected

| Option | Why rejected |
|--------|--------------|
| Keep 4 themes (White, Paper, Grey, Night) | Outdated iOS 15 Apple Books. Item 8 explicitly names 6 modern themes. |
| 6 themes only for reading views | User confirmed universal application. |
| Page/scroll mode selector | Explicitly excluded. |
| Double-column (iPad) layout | Explicitly excluded. |
| Brightness slider | Explicitly excluded. |
| Match Light/Dark/System only (3 modes) | User confirmed all 4, including Match Surroundings. |
| Subset of fonts (6 from existing plan) | User confirmed full ~15 Apple Books font set. |
| Flat columns in database for spacing | Would require 12+ new columns. Apple Books stores as a single config bundle. |

## Open questions

### Q1: Storage format for per-theme customizations

The `preferences` table currently has a `theme text not null default 'white'` column. Apple Books stores customization data as a single settings bundle (a plist on disk). Our options:

- **Option A:** One JSON column (`theme_prefs text`) in `preferences` containing all customizations: current theme, appearance mode, and per-theme overrides (font, bold, all 4 sliders, justification, font size) for all 6 themes. This maps closest to Apple Books' single-bundle approach.
- **Option B:** Extend `preferences` with individual columns for each setting (font text, line_spacing real, char_spacing real, word_spacing real, margins real, justification boolean, appearance text). Per-theme overrides would require 6 rows or a new table.

**Blocks:** Database migration script, the prefs core module, and the entire storage layer for the theme system.

### Q2: Match Surroundings on devices without an ambient light sensor

Match Surroundings requires the front-facing ambient light sensor (iPhone 8+ and later). On older devices or simulators, this sensor is unavailable. Apple Books falls back to Match Device. Should we detect sensor availability and silently fallback to Match Device on unsupported hardware?

**Blocks:** The appearance mode selector UI, the `activeTheme()` logic in `@better-rss/core/prefs.ts`.

### Q3: How the six themes map to the existing design-token system

The current `tokens.ts` uses semantic tokens (background, surfaceOne, textHigh, textMedium, textLow, border) with 7 values per theme. Mapping 6 themes (with both light and dark variants) to this system means:

- Each of the 6 themes needs light and dark variants, each with 7 tokens (42 theme × token combinations).
- The existing accent color (#D9480F) was used throughout the app for buttons, badges, and navigation. If the theme applies universally, **should the accent color change per theme** (as it does in Apple Books)? Currently Apple Books does not change accent colors — the accent is app-level and static. Keep it?

**Blocks:** Writing new theme tokens, refactoring components that use `accent` / `danger` / `collectionColors`, updating the `useTheme()` hook.

### Q4: Font rendering in React Native

React Native's font system uses `FontFamily` names (not PostScript names). Six of the 15 Apple Books fonts are iOS system fonts (San Francisco, Charter, Iowan Old Style, Georgia, Avenir Next, Helvetica Neue). The full set (~15) includes fonts like Canela, Athelas, New York, and Publico that are **not** standard iOS system fonts. Canela, in particular, was introduced in iOS 16 as an OS font but may not be available in the RN font registry by PostScript name.

**How to resolve:** Test availability at runtime for the non-standard fonts; skip any that aren't in the RN font list and fall back to the nearest available.

**Blocks:** Building the font picker in the Aa sheet, the per-theme font override logic.

## Files affected (scope)

| File | Action |
|------|--------|
| `apps/mobile/src/theme/tokens.ts` | Rewrite: 6 themes × 2 variants (light/dark), each with 7 semantic tokens. Remove old 4 themes. |
| `apps/mobile/src/theme/useTheme.ts` | Rewrite: resolve current theme + appearance mode + per-theme overrides; support Match Surroundings. |
| `apps/mobile/src/data/opml.ts` | Unchanged (item 1 already fixed export). |
| `apps/mobile/src/data/` (new) | Add theme data module (theme presets, font list). |
| `@better-rss/core/prefs.ts` (new) | `activeTheme()` logic: theme × appearance × override resolution. |
| Database schema | Add JSON `theme_prefs` or extend `preferences` table. |

## Notes

- The existing 00-goal.md describes "pick from about six fonts, four colors, and light, dark or system mode" — this was written before iOS 16, when Apple Books had 4 themes. This research document supersedes that description and captures the current (iOS 16+) Apple Books behavior, which is what Item 8 asks us to match.
- The research from 01-research.md (finding F21) about "four colors = four reader themes" is superseded by this document: we now use 6 themes, not 4.
