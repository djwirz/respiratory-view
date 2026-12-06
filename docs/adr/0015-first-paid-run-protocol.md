# ADR-0015: How the paid runs are done: staged, capped, reported as they came

- Status: accepted
- Date: 2026-12-06

## Context
ADR 0014 built the evals without spending money. The prompt and the agent loop had never run on a model. CLAUDE.md says paid runs need Dan's go-ahead and a cost cap. Dan approved a total of $3 for the first Haiku run on 2026-12-06.

## Decision
- **Dry run by default.** `rv-eval run` prints the cases, repeats, model and cap and calls nothing; only `--spend` calls the API. It refuses without a key and without the data loaded.
- **Staged spend, one total.** A smoke run (one case, one repeat, cap $0.30), then one live request through the summary service (per-request cap $0.25), then the full run (8 cases, 3 repeats, cap $2.40). The total stays under $3. A stage that fails or hits its cap stops the sequence.
- **The cap is enforced by `Budget`** before every model request, and the run stops before an attempt that an attempt as dear as the dearest so far would overshoot. A request in flight can overshoot by its own cost.
- **What counts as a failure.** A model that refuses, runs out of steps, or does not give the answer structure has failed that attempt. Trouble with the infrastructure (API errors, the cap mid-attempt, the FHIR server) is an error, kept in `errors.jsonl`, never scored as a wrong answer.
- **No prompt or tool-description change after seeing results in the same PR** (ADR 0006: a change needs a before and after). A scorer fix is allowed, and said so with both outcomes, because a scorer is not the system under test. The first run exposed one: a zero-use check that called a true "0 puffs" on all-confirmed days wrong; it is now per sentence and per inhaler.
- **What is kept.** `results.jsonl`, `errors.jsonl` and `summary.json` of a run are committed under `runs/`. Trajectories (every tool result as the model saw it) stay local: they are large and reproducible from the data.
- **The key** is read from the environment or an untracked `.env`, only that name, and never printed, logged or committed.
- **Reporting** is per case, as passes over repeats, with every failure listed and the actual spend from the budget. No average hides a case.

## Consequences
Three repeats of one model on eight cases shows that the plumbing works and where the checks bite; it does not support a claim about quality in general. The checks are lexical and there is no judge yet. Sonnet and prompt changes are separate, later, and each needs its own go-ahead and cap.
