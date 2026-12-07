# ADR-0016: Re-pin to late-sync's current export, with timed sets for "late data lands"

- Status: accepted
- Date: 2026-12-06

## Context
ADR 0009 pinned a snapshot from late-sync `1c32116`. It had no last sync time, and it was one moment of data, so the "late data lands" step was tested with hand-made edits. We asked late-sync for two things (spec §5.3): a last sync on each `Device`, and an export as of an earlier day. Both are merged there: the `last-sync` extension (its ADR 0013) and `fhir export --as-of` (its ADR 0014). late-sync's session exported our five patients again, unchanged, with provenance.

## Options considered
1. **Re-pin the files here** (the full end-of-run export plus three as-of sets), keeping the snapshot approach of ADR 0009.
2. **Read late-sync's live output** (run its pipeline in Compose or CI): always current, but Kafka, Postgres and a simulation in every run.
3. **Keep the hand-edits** for the update step: no new data, but it tests our own edits, not late-sync's behaviour.

## Decision
Option 1. This supersedes the pin in ADR 0009 (its reasoning stands).
- `fixtures/late-sync-seed-1/adherence-*.json` are the end-of-run export from late-sync `10389c6`. The same five patients, and the same ids as before.
- `fixtures/late-sync-seed-1/as-of/<day>/adherence-*.json` are the same five as late-sync knew them on 2026-09-15, 2026-10-22 and 2027-02-01 (made at late-sync `c2e0a58`). The last equals the full set except for `issued`.
- The "late data lands" step is loading an earlier set, opening the page, loading a later set over the same ids, and pressing Refresh. `load-adherence --as-of <day>` does it. The as-of rule (one-day resolution, from replay history and simulated arrival time) is late-sync's ADR 0014, not ours; we do not re-derive it.
- The last sync shown is the `Device` extension's value, as late-sync wrote it. When a Device has none, the app still says "Last sync not reported."

## Why
The step now exercises real data landing, from the real pipeline, and the end-of-run set carries the real last sync. It costs a few megabytes of files and nothing to run.

## Consequences
- The new export differs from the old pin: controller days can now be zero or below schedule (50 confirmed zero-dose days across the five patients), nine days changed state, and rescue is unchanged. Figures in tests and docs were re-derived from the files, not edited by guess.
- Real syncs can come after the record's last day, so the last-sync sentence now says "N days after the record ends" in that case. It used to say "the last day of the record" for any sync on or after it.
- The committed model-run results (README) were made on the earlier snapshot. They are not re-run here; a run on this data needs its own go-ahead and cost cap.
- A snapshot still has one history. Reading live output stays a later choice.
