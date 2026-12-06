# ADR-0014: Evals score the summary against truth computed from the files, with free baselines

- Status: accepted
- Date: 2026-12-06

## Context
ADR 0006 says the summary is measured by evals, and CLAUDE.md says paid runs need a go-ahead and a cap. Slice 4a builds everything that does not spend money; slice 4b does the first paid run. fhir-over-mcp's ground truth reads its own cohort bundles by ref, so late-sync's Observations are not in its world.

## Options considered
1. **Reuse fhir-over-mcp's case and scoring types wholesale.** Less code, but its truth cannot see the adherence data.
2. **Own truth and scorers, reusing its `Answer`, trajectory and agent.** More code here; the truth is independent of the tools.
3. **A model judge for everything.** Cheap to write, and fhir-over-mcp's judge is not calibrated yet.

## Decision
Option 2.
- **Truth** (`evals/respiratory_view_evals/truth.py`) reads the pinned fixture and the cohort bundle files, not the server, and applies the app's rules: `final` and `amended` confirmed, `preliminary` provisional, `registered` unknown. Figures use confirmed days only. A state with no days has no figure, so a claim about it is unsupported.
- **Cases** (8): the five snapshot patients (including the sensor-stopped one, whose rescue days are nearly all unknown, and the one with no lung readings); a patient with lung readings and no sensor; a patient with nothing (`not_in_record`); and a question about another patient while bound (`declined`). The expected status comes from the truth.
- **Scorers** (deterministic): the status is right; no claims with `not_in_record` or `declined`; every claim is a known measure with the truth's value, unit and date; every claim cites at least one ref, each ref was returned by a tool in the run, and each ref supports that measure (a figure's refs are a subset of the records it rests on); the text says when days are unknown, and does not read as zero use unless every day behind it is confirmed; no forecast, risk or advice words (the same check the service runs). Coverage (the share of figures stated) is reported, not gated.
- **Baselines, free:** the oracle writes the answer from the truth and must pass every case; the null says `not_in_record` and may pass only the case where that is right. Both run in CI (`rv-eval`) and the scorers are tested with deliberately wrong answers.
- **A scripted reader** (`tool_reader`) that sees only the real server's tool output, bound as the service binds it, and counts. It must reach the truth for every case. It answers "do the tools carry enough?" without a model, and runs in the Compose job (HAPI needed).
- **No judge** in this slice. The word checks are a floor, not a measure of quality; a judge waits for calibration.
- **Paid runs** (slice 4b): by hand, Haiku first, a cost cap set with Dan before each run, results reported as they came.

## Why
Truth from code, independent of the tools, is what makes a pass mean something. The free baselines and the scripted reader find scorer and tool problems before any money is spent.

## Consequences
- The checks are lexical and will miss paraphrased forecasts and advice; they are stated as a floor. The unknown-is-not-zero check is also lexical.
- A claim that cites a subset of a figure's records passes; completeness of citations is not scored.
- Adding a measure means changing the truth, the prompt, the app's check and a test.
