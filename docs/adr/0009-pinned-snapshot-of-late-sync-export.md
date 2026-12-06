# ADR-0009: Build against a pinned snapshot of late-sync's real export

- Status: accepted
- Date: 2026-12-06

## Context
ADR 0005 chose a seeded fixture generator here, because late-sync was unbuilt. Since then late-sync's slice 6 has merged: it exports FHIR Observations and Devices (its ADR 0011) with a shape that differs from what ADR 0005 assumed. A day nothing proves is exported as `registered` with `dataAbsentReason`, not left out. A provisional count carries `comparator: >=`. There is no last sync time. A generator here would re-implement that mapping and could drift from it.

## Options considered
1. **Commit a few patients' bundles from the real export, with a provenance note,** and test the app's mapping against them.
2. **Keep the generator:** self-contained, but a second copy of late-sync's mapping.
3. **Run late-sync in this repo's CI:** always current, but Kafka, Postgres and a simulation in every run, and a hard dependency on another repo's pipeline.

## Decision
Option 1. `fixtures/late-sync-seed-1/` holds five patients' bundles, copied unchanged from `late-sync fhir export` (seed 1, late-sync commit `1c32116`); `PROVENANCE.md` says how and why these five. This supersedes ADR 0005.

## Why
It is the real shape, from the real pipeline, with every state present, and it costs about 1 MB and nothing to run. The snapshot is synthetic, as it was in ADR 0005, and claims nothing about real sensors.

## Consequences
The app's mapping tests read the snapshot, so a change in late-sync's mapping shows up only when the snapshot is refreshed; slice 5 reads live output instead. The snapshot has one moment of data, so a "late data lands" demonstration needs two exports of the same run, which is a question for late-sync (spec §5.3). The last sync time is still missing from late-sync's output (ADR 0010).
