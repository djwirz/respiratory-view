# ADR-0004: Show three day states and the last sync, never colour alone

- Status: accepted
- Date: 2026-12-05

## Context
late-sync marks each day `confirmed`, `provisional` or `unknown` (its ADR 0004), exported as FHIR `final`, `preliminary`, `amended`, or nothing. A blank day could be a true zero or a phone that hasn't synced. A clinician also needs to know how old the data is.

## Options considered
1. **Three distinct styles plus a last sync mark and "based on N of M days":** solid, hatched and outlined, empty and patterned.
2. **Confirmed days only:** simple, but hides the most recent days.
3. **A confidence band on provisional days:** richer, and implies a precision the pipeline doesn't have.

## Decision
Option 1. A day's state is carried by shape and pattern as well as colour. Each strip shows its sensor's last sync and the days it covers. Figures use confirmed days only and say how many.

## Why
It is the same evidence late-sync has, and nothing more. Accessibility and honesty point the same way.

## Consequences
The strips are likely hand-drawn SVG. Reference lines such as the asthma medication ratio target, if drawn, are labelled as reference and not as a verdict. The last sync time is not yet in late-sync's output (spec §5.3).
