# Where these files came from

late-sync's FHIR export for five synthetic patients, copied unchanged. Respiratory view builds against them (ADR 0009, re-pinned in ADR 0016, refreshed from the release tag below). The full end-of-run export is the `adherence-*.json` files here; the same five patients as late-sync knew them on three earlier days are in `as-of/<day>/`.

## Current pin: late-sync v1.0.0

- **late-sync:** tag `v1.0.0` (commit `65323c4`), clean checkout, uses synthetic-cohort v0.3.0. This repo still pins synthetic-cohort v0.2.0: the two tags have identical `bundles/` and `members.json` (the only additions are `inhalers.json` and a manifest entry), so the patient ids and bundles the app loads are the same.
- **Seed:** 1. 13 weeks to 2026-11-01, 40 sensors, every fault on (7,107 records sent for 4,510 puffs). `late-sync check` passed all six invariants (3,444 days confirmed, 0 wrong).
- **Commands:** `init`, `reset`, `simulate --seed 1`, `ingest --until-idle`, `archive --until-idle`, `work`, `fhir export --out <scratch>`, `replay`, then `fhir export --as-of <day> --out <scratch>` for 2026-09-15, 2026-10-22 and 2027-02-01, on late-sync's own Docker stack. The five patients' files were copied unchanged from the scratch folder; nothing was edited in the late-sync repo.
- **Date:** 2026-12-06.
- **Patient ids:** the same five, every resource id identical to the previous pin.
- **What differs from the previous pin (`10389c6` and `c2e0a58`):** compared resource by resource, ignoring `issued`, in all four sets. Only each Device's `last-sync` `valueDateTime` differs, and only in its offset: it is now written in the America/New_York local offset (`-04:00` or `-05:00`, late-sync's ADR 0015) instead of `+00:00`, for the same instant. Every Observation, status and count is identical, so the day-state counts and the per-patient tables below still hold, and the as-of tables' last-sync times are the same instants (shown there in UTC). The date the app prints is the local day: a sync at `2026-11-05T01:12:00+00:00` is now `2026-11-04T20:12:00-05:00` and shows as 2026-11-04.
- **Not run:** the `late-sync fhir load` / HAPI check (we load into our own HAPI instead).

## Earlier provenance notes (kept as written)

"Old snapshot" means the first pin, from late-sync `1c32116`. Times in the as-of tables below are UTC; the files now carry the local offset.

---

late-sync's FHIR export for five synthetic patients, copied unchanged from `fhir/` (one `adherence-<patient id>.json` each, same naming and shape as `fixtures/late-sync-seed-1/`).

- **late-sync commit:** `10389c6` (origin/main, PR #15 merged; includes PR #13 ADR 0012, PR #14 ADR 0013 and the missed-doses change). Clean checkout, nothing uncommitted.
- **Seed:** 1. 13 weeks to 2026-11-01, 40 sensors, every fault on (7,107 records sent for 4,510 puffs).
- **Command:** `init`, `reset`, `simulate --seed 1`, `ingest --until-idle`, `archive --until-idle`, `work`, `fhir export` (then `replay` and `check`, which passed all six invariants: 3,444 days confirmed, 0 wrong). Run on an isolated Docker stack (own Kafka and Postgres, ports 19092 and 5434), because the shared one was being reset by another process's integration tests mid-run (see the first attempt note below).
- **Date:** 2026-12-06.
- **Patient ids:** the same as the old snapshot. All five are in the new export and every resource id is identical to the old files.

## What differs from the old snapshot (1c32116)
- **Device `last-sync` extension present** on all 10 Devices (url `http://example.org/late-sync/StructureDefinition/last-sync`, `valueDateTime` = latest stored sync's `phone_time`, ISO with `+00:00`). ADR 0013. A sensor that never synced would have none; all ten here synced.
- **Controller values changed** (the missed-doses change): 146 controller Observations (of 5 patients) have a different `valueQuantity` and `component` (doses taken vs scheduled), the same days as `final`. The old files had no zero controller days and none below schedule; now 50 final controller days are zero and 146 are below schedule. **Controller days are no longer all confirmed-and-full: they are still `final` when proven, but the count can be 0 or low.** `abf523c9` still has every day `final` (as a baseline, with counts now varying).
- **A few status changes** (9 Observations of about 900, seen as day-state shifts from the changed puff counts): e.g. `6fb2a51e` controller 83 -> 84 final, 7 -> 6 registered; `7838a42f` controller 85 -> 88 final, 4 -> 1 registered, 2 preliminary and 2 clock-jump notes unchanged. Rescue Observations have identical status and value.
- **`issued` timestamps differ on nearly every Observation** (they are the time the pipeline wrote the day, real clock time of this run). Ignore them for comparison.
- Shape otherwise unchanged (ADR 0011).

## Per patient (states: controller / rescue)
- 714e0bac: ctrl final 55, preliminary 1, registered 35; rescue final 91 (unchanged)
- 6fb2a51e: ctrl final 84, prelim 1, registered 6; rescue final 84, prelim 3, registered 4
- 7838a42f: ctrl final 88, prelim 2, registered 1; rescue final 91; 2 clock-jump notes
- 41b93c2f: ctrl final 91; rescue prelim 1, registered 90 (stopped sensor)
- abf523c9: ctrl final 91; rescue final 91

Synthetic data only. Not a medical device; gives no clinical advice. Note: one first attempt on the shared stack was discarded (its tables were reset by someone else's test run mid-way and exported all `registered`); these files come from the clean second run.

## As-of exports (`as-of/<day>/`)

Made at late-sync `c2e0a58` (origin/main, includes `fhir export --as-of`, ADR 0014), seed 1, a fresh run on 2026-12-06 (same data as the files above: same counts, only `issued` differs). Commands: the pipeline as above, `late-sync replay`, then `late-sync fhir export --as-of <day> --out ...` for each day; the five patients' files copied unchanged. Day resolution: each effective time is the end of that local (America/New_York) day.

| Folder | Effective time (Bundle `timestamp`) | What it is |
|---|---|---|
| `as-of/2026-09-15/` | 2026-09-16T04:00:00+00:00 | early-mid run |
| `as-of/2026-10-22/` | 2026-10-23T04:00:00+00:00 | about 10 days before the period ends (2026-11-01) |
| `as-of/2027-02-01/` | 2027-02-02T05:00:00+00:00 | after the last arrival: equals the live export except `issued` (checked for all five patients) |

Note: the end of the period itself (2026-11-01) is not the final state: syncs keep arriving for weeks after. 714e0bac's controller never changes after about 2026-10-10 (that sensor stopped syncing).

## Day states per patient and time (confirmed / provisional / unknown, of 91 days) and each Device's `last-sync`

### 714e0bac

| As of | Controller c/p/u | Rescue c/p/u | Controller last-sync | Rescue last-sync |
|---|---|---|---|---|
| 2026-09-15 | 42 / 1 / 48 | 43 / 1 / 47 | 2026-09-15T00:37:00+00:00 | 2026-09-15T15:01:00+00:00 |
| 2026-10-22 | 55 / 1 / 35 | 80 / 1 / 10 | 2026-09-27T10:35:00+00:00 | 2026-10-22T14:51:00+00:00 |
| 2027-02-01 | 55 / 1 / 35 | 91 / 0 / 0 | 2026-09-27T10:35:00+00:00 | 2026-11-04T21:02:00+00:00 |

### 6fb2a51e

| As of | Controller c/p/u | Rescue c/p/u | Controller last-sync | Rescue last-sync |
|---|---|---|---|---|
| 2026-09-15 | 43 / 1 / 47 | 43 / 1 / 47 | 2026-09-15T15:36:00+00:00 | 2026-09-15T20:32:00+00:00 |
| 2026-10-22 | 79 / 1 / 11 | 80 / 1 / 10 | 2026-10-21T17:54:00+00:00 | 2026-10-22T18:06:00+00:00 |
| 2027-02-01 | 84 / 1 / 6 | 84 / 3 / 4 | 2026-10-26T17:30:00+00:00 | 2026-11-03T04:55:00+00:00 |

### 7838a42f

| As of | Controller c/p/u | Rescue c/p/u | Controller last-sync | Rescue last-sync |
|---|---|---|---|---|
| 2026-09-15 | 39 / 1 / 51 | 42 / 1 / 48 | 2026-09-11T21:09:00+00:00 | 2026-09-14T16:49:00+00:00 |
| 2026-10-22 | 77 / 3 / 11 | 80 / 1 / 10 | 2026-10-23T01:53:00+00:00 | 2026-10-22T10:45:00+00:00 |
| 2027-02-01 | 88 / 2 / 1 | 91 / 0 / 0 | 2026-11-02T23:31:00+00:00 | 2026-11-05T01:12:00+00:00 |

### 41b93c2f

| As of | Controller c/p/u | Rescue c/p/u | Controller last-sync | Rescue last-sync |
|---|---|---|---|---|
| 2026-09-15 | 38 / 1 / 52 | 0 / 1 / 90 | 2026-09-10T19:38:00+00:00 | 2026-08-03T22:26:00+00:00 |
| 2026-10-22 | 60 / 1 / 30 | 0 / 1 / 90 | 2026-10-03T01:18:00+00:00 | 2026-08-03T22:26:00+00:00 |
| 2027-02-01 | 91 / 0 / 0 | 0 / 1 / 90 | 2026-11-05T03:16:00+00:00 | 2026-08-03T22:26:00+00:00 |

### abf523c9

| As of | Controller c/p/u | Rescue c/p/u | Controller last-sync | Rescue last-sync |
|---|---|---|---|---|
| 2026-09-15 | 41 / 3 / 47 | 43 / 1 / 47 | 2026-09-15T22:52:00+00:00 | 2026-09-15T18:18:00+00:00 |
| 2026-10-22 | 78 / 3 / 10 | 80 / 1 / 10 | 2026-10-22T18:51:00+00:00 | 2026-10-22T10:16:00+00:00 |
| 2027-02-01 | 91 / 0 / 0 | 91 / 0 / 0 | 2026-11-04T15:04:00+00:00 | 2026-11-05T00:52:00+00:00 |

