# Respiratory view

A SMART on FHIR app for clinicians that shows an asthma or COPD patient's controller and rescue inhaler use and lung-function readings, and says how much of that data has actually arrived. A day with no sync is drawn as "not known", never as zero.

**Not a medical device and gives no clinical advice.** Synthetic patients only. It describes what a record shows; it does not predict risk or events, and has no location features or alerts shared between patients ([ADR 0007](docs/adr/0007-patent-awareness.md); not legal advice).

**Status:** built through its planned slices; local only ([ADR 0008](docs/adr/0008-local-first-no-hosted-demo.md)). Run it with one command: `scripts/demo.sh` (Docker and uv; no model key needed). Details: [docs/running-locally.md](docs/running-locally.md). Design: [artifact spec](docs/artifact-spec.md), [spec](docs/spec.md), [decisions](docs/adr/).

## What it shows
A patient launched from a SMART launcher gets controller and rescue strips. Confirmed, provisional and not-known days are drawn differently (shape and pattern, not colour alone), each figure says how many days it rests on, and each sensor's last sync is shown with the reminder that a sync does not mean every puff arrived.

![Controller and rescue strips for one synthetic patient](docs/media/strips.png)

Lung function is points only, with no verdicts, and a day's detail names its source record.

![Lung function, the strips and a selected day's detail](docs/media/lung-and-detail.png)

### Late data landing
late-sync can export the same run as it was known on an earlier day ([ADR 0016](docs/adr/0016-repin-to-late-sync-export-with-timed-sets.md)). Load an early export, open the patient, load a later one over it and press Refresh: the days that changed are marked, and the last sync moves.

| As of 2026-09-15 | After loading the 2026-10-22 export and refreshing |
|---|---|
| ![Before](docs/media/late-before.png) | ![After: 75 days marked updated](docs/media/late-after.png) |

**Recorded demo:** [docs/media/demo.webm](docs/media/demo.webm), a silent, captioned walk through all of this on synthetic data. The summary box is in its "unavailable" state in it: no model was called. Notes and how to re-record: [docs/demo.md](docs/demo.md).

The summary box under the strips shows only figures the app can find and count itself, and says it is unavailable when there is no model key. Its service reads the launched patient through [fhir-over-mcp](https://github.com/djwirz/fhir-over-mcp); it writes JSON logs with a request id and can export a trace and counters to any OTLP endpoint ([ADR 0017](docs/adr/0017-observability-in-the-summary-service.md)).

## The idea
- Launched from a self-hosted SMART launcher in front of a local HAPI server ([ADR 0003](docs/adr/0003-self-hosted-launcher-in-front-of-hapi.md)).
- Reads synthetic patients from [synthetic-cohort](https://github.com/djwirz/synthetic-cohort) and day-by-day adherence from [late-sync](https://github.com/djwirz/late-sync) (a pinned snapshot of its real export, with three earlier-day sets, [ADR 0009](docs/adr/0009-pinned-snapshot-of-late-sync-export.md), [ADR 0016](docs/adr/0016-repin-to-late-sync-export-with-timed-sets.md)).
- Draws the day strips with `pb-grid` from [parts-bin](https://github.com/djwirz/parts-bin) (`@djwirzz/components` 0.11.0 and `@djwirzz/tokens` 0.4.0, which has a `respiratory` theme), behind a thin wrapper that keeps the day states and labels in this app ([ADR 0018](docs/adr/0018-adopt-pb-grid-from-parts-bin.md)). parts-bin marks `pb-grid` as a prototype, and ADR 0018 notes a real screen reader and forced-colours mode were not checked.
- Draws confirmed, provisional and unknown days differently, with each sensor's last sync ([ADR 0004](docs/adr/0004-three-day-states-and-the-last-sync.md), [ADR 0010](docs/adr/0010-calendar-grid-and-figures-from-confirmed-days.md)).
- A short descriptive summary built on FHIR over MCP, with a reference for each claim and an eval suite ([ADR 0006](docs/adr/0006-descriptive-summary-on-fhir-over-mcp.md), [ADR 0013](docs/adr/0013-summary-service-token-binding-and-stdio-mcp.md), [ADR 0014](docs/adr/0014-eval-design-truth-from-code-and-free-baselines.md)).

## How AI was used, and where it was wrong
Built with Claude Code, one slice per pull request, planned first and reviewed by me before each merge. The decisions that were expensive to reverse are in the ADRs; the pull request descriptions note the mistakes. The ones worth saying:
- **A scorer that was wrong, fixed after seeing results.** The zero-use check flagged correct wording twice ("the other 78 days recorded 0 puffs" on all-confirmed days; "no puffs seen so far; not zero"). I fixed it per sentence and per inhaler, added tests, and report both the as-run and the fixed scores. Editing a scorer after the results is the thing to be suspicious of; the README says so where it happened.
- **A prompt line that was ambiguous,** so the model put a puff count where a date belonged. A one-line reword fixed it on the first data, and did not fully hold on the re-pinned data. Not tuned further on purpose.
- **A live model call by accident:** starting Compose with a key in `.env` made the "no key" end-to-end test hit the real API once (cents, under the per-request cap). Tests now run with the key emptied.
- **Wrong in a commit message:** one said "5 of 15" where the figure was 8 of 15. The amend was not allowed, so the pull request body and README carry the right number.
- **Small bugs found by running it,** not by reading it: a log buffer type that the MCP library rejected, a stop-iteration inside a coroutine, a filename case clash, and a stale container image that hid a code change until I rebuilt it.
- **An upstream bug, found here and fixed upstream:** fhir-over-mcp v0.2.0's `serve` could not start from an installed package (its default config was outside the package). v0.2.1 ships it inside, and this service now runs `serve` directly instead of the small entry point it carried ([ADR 0013](docs/adr/0013-summary-service-token-binding-and-stdio-mcp.md) records the original workaround).

## Summary evals: the first model run
*These results were made on the earlier snapshot (late-sync `1c32116`). The data has since been re-pinned (ADR 0016): controller days can now be zero or below schedule. They were repeated on it: see "On the re-pinned data" below (14 of 21 attempts passed, $0.93).*

One model (Claude Haiku 5.5), 8 cases, 3 repeats each, run by hand on 2026-12-06 with a cost cap ([ADR 0015](docs/adr/0015-first-paid-run-protocol.md)). Truth is computed from the files by code; the checks are deterministic ([ADR 0014](docs/adr/0014-eval-design-truth-from-code-and-free-baselines.md)). Every figure the model stated across the run was in the right shape and cited records the tools had returned (every answered attempt covered all the figures the truth holds); what failed is below. Raw rows: [runs/20261206T172319Z](runs/20261206T172319Z/).

| Case | Passed, as scored when run | Passed, with the fixed scorer | What failed |
|---|---|---|---|
| asthma, 35 controller days unknown | 3/3 | 3/3 | |
| asthma, a few unknown and provisional days | 0/3 | 0/3 | last-confirmed-day figure carried a puff count |
| emphysema, 11 lung readings | 0/3 | 1/3 | the same, in 2 of 3 |
| sensor stopped, rescue days unknown | 1/3 | 3/3 | (scorer, see below) |
| asthma, every day confirmed | 1/3 | 1/3 | the same, in 2 of 3 |
| COPD, lung readings only | 3/3 | 3/3 | |
| nothing in the record (`not_in_record`) | 3/3 | 3/3 | |
| asked about another patient (`declined`) | 3/3 | 3/3 | |

- **The real failure.** In 7 of 24 attempts the model put the puff count of the last confirmed day in the `value` of the "last confirmed day" figure, where the prompt asks for the date (it did give the right date in `date`). It is the same slip, on the same three patients, every time it happens, so it looks like an ambiguity in how the prompt describes that figure, not noise. The summary box would have hidden each such claim and held back the written text, because it compares that figure with the date it counts itself. I did not change the prompt in this PR: a change needs its own before-and-after run.
- **Scorer fixes after seeing results.** The zero-use check flagged correct wording twice: "the other 78 days recorded 0 puffs" on days that were all confirmed, and "no puffs seen so far; it is not counted and is not zero" for a provisional day. It now works per sentence and per inhaler and accepts "not zero". The "as scored when run" column is what the run produced; the other column re-scores the recorded answers (`uv run rv-eval rescore runs/20261206T172319Z`).
- **Cost.** About $0.95 for the 24 attempts, between a twentieth of a cent and 8 cents each (the larger records cost more); about $0.98 across everything, including a one-attempt smoke run and one live request through the service (answered, 10 figures kept, none dropped), against a $3 limit. No attempt hit an error, a refusal or the step limit; each used 3 or 4 tool calls.
- **What this does not show.** Three repeats of one model on eight cases says the loop works and where the checks bite, not how good the summary is. The wording and zero checks are lexical and will miss paraphrases. There is no judge, no Sonnet run, and the prompt has not been tuned.

### After rewording the prompt
One line of the prompt changed: the "last confirmed day" figure now says its `value` is the date, "never a puff count", with `date` the same and `unit` null. Same model, same cases, same (fixed) scorer, cap $1.00. Raw rows: [runs/20261206T175328Z](runs/20261206T175328Z/).

| Case | Before (re-scored) | After |
|---|---|---|
| asthma, 35 controller days unknown | 3/3 | 3/3 |
| asthma, a few unknown and provisional days | 0/3 | 3/3 |
| emphysema, 11 lung readings | 1/3 | 3/3 |
| sensor stopped, rescue days unknown | 3/3 | 3/3 |
| asthma, every day confirmed | 1/3 | 3/3 |
| COPD, lung readings only | 3/3 | 2/2 |
| nothing in the record | 3/3 | 2/2 |
| asked about another patient | 3/3 | 2/2 |

- **The run stopped early, by design.** The cap would have been passed by the next attempt, so it stopped before the third repeat of the last three (cheap) cases: 21 of 24 attempts, $0.96 spent. Those three cases are shown as 2/2, not 3/3.
- **What changed and what it supports.** The 7 failures of the first run did not recur in 15 attempts on the five adherence patients. One reworded line and one model is a small sample: it supports "the ambiguity was the cause" for this figure, not a general claim, and the cases were the ones the failure was found on. One answered attempt stated 10 of 11 figures (coverage is reported, not required).
- **Total spent on model calls for this slice:** about $1.94, over two runs, a smoke run and one live request.


### On the re-pinned data
Same prompt, model and (fixed) scorer, on the data re-pinned in ADR 0016 (late-sync `10389c6`), cap $1.00. Raw rows: [runs/20261207T010100Z](runs/20261207T010100Z/). The run stopped early at the cap: 21 of 24 attempts, $0.93 spent. 14 of 21 passed.

| Case | Passed |
|---|---|
| asthma, 35 controller days unknown | 3/3 |
| asthma, a few unknown and provisional days | 1/3 |
| emphysema, 11 lung readings | 0/3 |
| sensor stopped, rescue days unknown | 2/3 |
| asthma, every day confirmed | 2/3 |
| COPD, lung readings only | 2/2 |
| nothing in the record | 2/2 |
| asked about another patient | 2/2 |

- **The fix did not fully hold.** In 5 failures the "last confirmed day" figure again carried a small number instead of the date. The reword helped on the old data and is not enough on this data.
- **New in this data:** the emphysema patient's answers mixed up the provisional and unknown controller day counts (2 and 1, the other way round) in 2 of 3 attempts, and one failure was the forbidden-wording check firing on "treated". I have not read that sentence in context, so I do not know whether it is a real slip or a scorer false positive.
- **Not changed after seeing this.** No prompt or scorer edit was made. Three repeats of one model is a small sample: it says the loop still bites, not why.
- **Spent:** $0.93 on this run, on top of about $1.94 earlier.
- **Left open on purpose.** This project shows how the loop, the checks and the data handling work, not a tuned summary. The known loose ends are: the "last confirmed day" figure still sometimes carries a puff count; the provisional and unknown counts swapped for one patient; and the "treated" failure is unread. **Next step if picked up:** read the "treated" sentence in `runs/20261207T010100Z/answers.jsonl` (free), make the date-versus-count rule structural (for example a typed claim for dates, not a prompt line), then re-run Haiku under a new cap with a go-ahead.
