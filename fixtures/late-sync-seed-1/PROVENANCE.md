# Where these files came from

late-sync's FHIR export for five synthetic patients, copied unchanged. Respiratory view builds against them until it reads late-sync's live output (ADR 0009, slice 5).

- **Made by:** `late-sync fhir export` on seed 1 (13 weeks to 2026-11-01, 40 sensors, every fault on), at late-sync commit `1c32116` (slice 6 merged). The export code (`src/late_sync/fhir.py`) was unchanged in the working tree it ran in; that tree also held unrelated, uncommitted slice 7 edits.
- **Shape:** late-sync spec §6 and its ADR 0011. One `Device` per sensor, one `Observation` per patient, role and day. `final` is a proven day (zero included), `preliminary` a day not yet proven (a count is "at least", `comparator: >=`), `registered` with `dataAbsentReason` a day nothing proves. Values are in a local code system (`http://example.org/late-sync/CodeSystem/inhaler-use`).
- **Why these five** (chosen by counting states per patient, not by reading values):
  - `714e0bac…` all three states in one run, the patient the launch test uses
  - `6fb2a51e…` provisional days with and without a count, and unknown days
  - `7838a42f…` days carrying the "clock jumped" note
  - `41b93c2f…` a sensor that stopped: nearly every rescue day unknown
  - `abf523c9…` every day confirmed, as a baseline
- **Synthetic data only.** Not a medical device; gives no clinical advice.

Do not edit these files. To refresh them, re-export from late-sync and update this note.
