# ADR-0012: The last sync comes from late-sync's Device, and "updated" is a session-only mark

- Status: accepted
- Date: 2026-12-06

## Context
ADR 0010 showed "last confirmed day" because late-sync does not export when each sensor last synced. Dan wants the real last sync date, with the caveat that a sync does not promise every record arrived. The spec's failure table also says a refresh should mark days that changed while the page was open.

## Options considered
For the last sync:
1. **Read a `last-sync` extension on the sensor's `Device`** (`http://example.org/late-sync/StructureDefinition/last-sync`, a `valueDateTime`), proposed to late-sync, and say "Last sync not reported" until it exists.
2. **Derive a stand-in from the Observations** (`issued`, or the last confirmed day) and call it a sync: wrong, and it would hide that the real one is missing.
3. **Wait:** nothing shown.

For updated days:
4. **Compare each load with the previous one in this browser session** (`sessionStorage`) and mark what changed.
5. **Keep history in the browser for good** (`localStorage`): longer memory, but patient data persisting in a browser.
6. **Ask the server for history:** needs a late-sync feature that does not exist.

## Decision
Options 1 and 4. The last sync reads the extension and prints it with the sentence "A sync does not mean every puff arrived"; "last confirmed day" stays beside it. Days whose state, number, doses or changed mark differ from the previous load in the same session get an outline, a corner dot and text "Updated since you last looked", and a count. Nothing is stored beyond the session, and an unavailable store means nothing is marked.

## Why
The last sync and the confirmed days answer different questions, and both are evidence. A session-only memory is enough for "something changed while I was here" and keeps patient data out of persistent browser storage.

## Consequences
The extension's shape is a proposal: late-sync decides it in its own ADR, and the app adapts. The snapshot has no last sync, so both strips say "not reported" until it is refreshed from a late-sync that exports it. The update mechanism is tested on a hand-made change to one patient's data, labelled test-only; the README's story of days changing waits for late-sync's real as-of export.
