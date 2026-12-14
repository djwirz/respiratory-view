# respiratory-view: instructions for Claude

A clinician-facing SMART on FHIR app that shows asthma and COPD patients' controller and rescue inhaler use and lung-function readings, says how much of that data has actually arrived, and offers a short descriptive summary built on FHIR over MCP and measured by evals. Data: `synthetic-cohort`, and `late-sync`'s output (a fixture until that exists). Use they/them for Dan.

## Status
Building. PR #1 (spec, artifact spec, ADRs 0001–0008) is merged. Slice 1 (stack and launch) is merged. Slice 2 (strips on a pinned snapshot of late-sync's real export, ADR 0009 and 0010) is merged. Slice 3 (lung function, day detail, last sync reading, updated marks; ADR 0011 and 0012) is merged. Slice 4a (summary service, summary box, evals with free baselines; ADR 0013 and 0014) is merged. Slice 4b (the first paid Haiku run under a $3 cap, ADR 0015, results in the README) is merged. Slice 5 (re-pin to late-sync's current export with its last-sync extension and three as-of sets, a real "late data lands" step; ADR 0016) is merged. A Haiku run on that data (14 of 21 passed, $0.93) is documented in the README with its loose ends and the next step; Dan chose to leave them open. The snapshot was then refreshed from late-sync's v1.0.0 release (same patients and days; each Device's last sync now in the local offset, so the app shows the local day; the synthetic-cohort pin stays at v0.2.0 because its bundles match v0.3.0). How to run it: `docs/running-locally.md`. Slice 6 (JSON logs, trace and counters in the summary service, `scripts/demo.sh`, the case study README; ADR 0017) is merged (PR #10); the spec's slice plan (§12) is complete. Open by choice: the model-eval loose ends and their next step in the README, a recorded demo, a Grafana dashboard, a hosted demo (needs a new ADR).

## How we work
- Pull requests only. Never push to `main`. Merged PRs are the project's record.
- Spec first, then one thin end-to-end slice per PR (spec §12). Start each slice in plan mode.
- **Problem first, and keep it small.** Add something only when an invariant or an acceptance criterion needs it.
- Every decision that would be expensive to reverse gets an ADR in `docs/adr/` (format: ADR 0001). Don't decide quietly in code.
- ADRs are written as `Accepted` in the PR that adds them; merging is the acceptance. Never rewrite a merged ADR's decision: add a new one that supersedes it.
- When the spec and the code disagree, stop and ask. If the decision changes, update the spec in the same PR.
- Built with Claude Code in the open: note real mistakes in PR descriptions; the case study gets a section on how AI was used and where it was wrong.

## Constraints
- Never employer code, data or names beyond what's public. Synthetic data only. If Dan offers a detail from their own employer's products, patients or data, don't write it into the repo.
- Public patterns only; sensor behaviour is invented or from public sources, and says which.
- **Patent line (ADR 0007):** no location features, no alerts or comparisons pooled across patients, no risk scores or forecasts, and no advice. The summary describes. These are not legal advice; claims were not read.
- Not a medical device and gives no clinical advice. Say so wherever figures are shown.
- TypeScript and React for the app, Python 3.12 (uv, ruff, mypy strict, pytest) for the summary service and evals.
- Free tiers first and local (ADR 0008). A few dollars a month of LLM API use is fine; never spend on paid eval runs without Dan's go-ahead, and always with a cost cap.
- Secrets never in the repo, logs, trajectories or PR text. The LLM key lives only in the summary service.
- Check current versions and docs (SMART launcher, fhirclient.js, MCP SDK, Claude API) before writing code; don't rely on memory.
- Numbers in docs: honest estimates in words, never false precision.

## Invariants (spec §7): never break these
1. **Silence isn't zero:** an unknown day is never shown or described as zero, and is in no figure.
2. **Status is visible:** each day's state is carried by shape or pattern, not colour alone.
3. **Read-only and scoped:** read scopes only; only the launched patient.
4. **Grounded:** every summary claim has a reference the app can resolve.
5. **Descriptive only:** no prediction, risk score or advice.
6. **Not a medical device,** and it says so.

## Local differences
- This project runs locally (ADR 0008): there is no deployed app to develop against.
