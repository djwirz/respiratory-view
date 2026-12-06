# ADR-0007: Patent awareness: no location, no pooled alerts, no risk prediction

- Status: accepted
- Date: 2026-12-05

## Context
Dan's research note of 2026-12-05 (build-plan `research/inhaler-patents-and-late-sync-2026-12-05.md`) lists patents near this area, from search excerpts. It names one on phone events plus location with notifications from pooled users (US 9,550,031), one on risk prediction (US 10,726,954, title only), and one on checking timed controller events against a dosage plan (US 10,255,412). No claims were read, statuses and owners are unconfirmed, and this is not legal advice. A prototype is not automatically exempt.

## Options considered
1. **Keep to what the product needs and record the lines it does not cross.**
2. **Ignore the question:** quickest, and unrecorded.
3. **Build broadly and check later:** costly to unpick.

## Decision
Option 1. This project has no location data or location-based feature, no alert or comparison pooled across patients, and no risk score or forecast of an event. The summary describes what the record shows and how sure it is. Any change to these lines needs a new ADR and a look at the claims first.

## Why
These are deliberate non-goals that are also product choices: the view should describe, not predict.

## Consequences
The environmental join (smoke days and rescue use) in the note is out. The eval checks that the summary contains no forecast. The README says what was left out and why. The claims of the patents named should still be read, and an attorney consulted, before any commercial use.
