# ADR-0010: A calendar grid of buttons, and figures from confirmed days only

- Status: accepted
- Date: 2026-12-06

## Context
ADR 0004 requires three visibly different day states, never carried by colour alone, with figures that say how many days they rest on. Spec §14 Q6 asked whether the strips are hand-drawn SVG or a chart library. late-sync does not export each sensor's last sync time, so ADR 0004's last sync mark cannot be drawn yet.

## Options considered
1. **A grid of weeks by weekday, each day a real `<button>` styled with CSS patterns.** Keyboard, focus and accessible names come with the element. State is carried by border style (solid, dashed, dotted), a pattern fill, and the mark (a number, `≥n`, `?`).
2. **Hand-drawn SVG:** full control of the patterns, but every accessibility behaviour is built by hand.
3. **A chart library:** a bar or line chart reads as a continuous trend, and a missing day has no honest place in one.

For the last sync:
4. **Wait for late-sync to export it.**
5. **Show "last confirmed day", derived from the `final` days, now.**

## Decision
Options 1 and 5. Figures use confirmed days only and always say "based on N of M days"; unknown and provisional days enter no figure. A provisional number is always shown as "at least", whatever comparator the Observation carries. A confirmed day without a number is drawn as unknown, never as zero. A table of the same days is offered under the strips.

## Why
Buttons give accessibility for free and make a day a thing you can focus and read. A calendar grid shows gaps as gaps. "Last confirmed day" says how far the evidence reaches without inventing a sync time.

## Consequences
The true "last synced N days ago" needs a late-sync change (a Device extension) and stays an open request (spec §14 Q1). Shading is extra, the mark and pattern carry the state. Reference lines are not drawn in this slice.
