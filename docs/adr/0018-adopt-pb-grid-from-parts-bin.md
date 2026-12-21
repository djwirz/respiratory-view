# ADR-0018: Adopt `pb-grid` from parts-bin for the day strips

- Status: accepted
- Date: 2026-12-21

## Context
ADR 0010 built the strips as a grid of buttons with CSS patterns, in this app. parts-bin (the shared design system) has since made that strip a component, `pb-grid` in `@djwirzz/components` 0.9.0, from this app's own strip: weeks across when wide, weeks down at 360 px (no sideways scroll), `role="grid"`, one tab stop, and the three day states carried by border, pattern and mark. Its brief says adoption needs a `respiratory` theme in `@djwirzz/tokens`, released with it. The app uses npm (`app/package-lock.json`), not pnpm.

## Options considered
1. **Keep our own strip.** Nothing changes; the two copies drift apart and 360 px keeps its sideways scroll.
2. **Adopt `pb-grid` directly,** mapping the app's data to its properties and events.
3. **Adopt it behind a thin wrapper** (`Strip.tsx` keeps its name, builds the cells, sets the colour, listens for the select event). Same as 2, with the mapping in one place.

## Decision
Option 3. The mapping lives in a pure function, `toGridCells(days, role, changed)`, in `app/src/grid.ts`, with unit tests. `Day` keeps its `unknown` state; the word becomes `not-known` only at the boundary. The app still decides every state, mark, shade level and accessible label (`describe`); the grid draws them. A date inside the record with no Observation is still passed as `not-known`: the grid fills no gaps. The invariants are unchanged: the grid draws "?" for a not-known cell whatever it is given and has no numeric property.

Settled with Dan on 2026-12-21:
- **Theme:** a `respiratory` theme in `@djwirzz/tokens`, with its own short ADR there. It takes the app's current colours; `ok`, `bad` and `warn`, which the app does not use, take holdfast's values and are documented as unused (no verdict colours: ADR 0007). Controller and rescue colours are extra tokens in the theme.
- **Week labels:** the grid's `columns` carry the week start, so the weeks-down layout can be read.
- **Key:** the grid's built-in key, on the rescue grid only, in our words, replacing `Legend`.
- **Keyboard:** arrow keys move focus only; Enter, Space or a click selects. Today arrows select and the day detail follows them; that changes. `wrap` is on, so down from Sunday goes to the next Monday as it does now.
- **Install:** both packages added with exact versions, in one PR with the swap. npm has no release-age policy here, so there is nothing to exempt; if one is set later, `@djwirzz/*` is exempt (Dan's standing decision for their own packages).
- **Checks:** unit tests, types and build locally; the e2e job in CI runs the Compose stack, so e2e is not run locally unless Dan asks.

## Why
One strip, maintained once, that already fits a phone and says its position to a screen reader (a row and a column, not just a pressed button). The wrapper keeps the app's meaning (what counts as confirmed, what a mark says) out of the design system.

## Consequences
- **What the reader sees changes a little:** larger cells, darker state borders, the grid's five shade steps, and for an updated day the corner dot without the heavier outline. Border style, pattern and mark per state stay.
- **Tests change:** the grid is in shadow DOM, so `.strip .cell` selectors give way to roles (`grid`, `gridcell`) and attributes (`data-state="not-known"`, `aria-selected`, `data-amended`). The arrow-key test becomes "arrows move, Enter selects". New axe checks cover both grids at 900 and 360 px.
- **Release order:** `@djwirzz/components` 0.9.0 asks for `@djwirzz/tokens ^0.3.0`, which does not allow 0.4.0, so parts-bin releases the theme and a components release with the wider range first. This PR's code waits for both on npm.
- **Not checked:** a real screen reader in the grid, forced colours (parts-bin says the same). Listed in the PR.
- **Bundle:** Lit comes with the grid; a few kilobytes gzipped, accepted.
- ADR 0010's strip decision (buttons with CSS patterns) is superseded for the strip; its rule that figures use confirmed days only, and "last confirmed day", stand.
