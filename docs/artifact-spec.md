# Artifact spec: Respiratory view

Draft for PR #1, 2026-12-05.

## One line
A SMART on FHIR app that shows a clinician an asthma or COPD patient's controller and rescue inhaler use and lung-function readings, and says how much of that data has actually arrived.

## Market skills it proves
SMART on FHIR launch and OAuth scopes, FHIR R4, healthcare UX, TypeScript and React, AI summaries with evals, MCP (as a consumer), Python (the summary service), testing and observability. Not yet checked against `resume-score.json`.

## Problem and users
- **Who has the problem:** a clinician opening a patient with asthma or COPD who wants to know, quickly, whether the controller is being taken and how often the rescue inhaler is needed.
- **What they do today:** read a chart, a number or a calendar. A blank day can mean "took nothing" or "the sensor hasn't synced", and the two call for opposite responses.
- **Why it matters:** a view that shows silence as zero will report poor adherence that may be a phone that was out of range. This app shows what is known, what may still change, and what is not known, plus when each sensor last synced.

## Scope
- **Must have:**
  - SMART EHR launch through a self-hosted SMART launcher in front of a local HAPI server holding the cohort and late-sync's resources.
  - A controller strip and a rescue strip, day by day, each day drawn as confirmed, provisional or unknown, with the last sync date of each sensor.
  - Lung-function readings over time.
  - A short descriptive AI summary built on FHIR over MCP, with a reference behind every claim.
  - An eval suite for that summary, run in CI without a model and by hand with one.
  - A fixture of late-sync's output shape so the app can be built before late-sync is finished.
  - Tests, CI, ADRs, a one-command local stack.
- **Nice to have:** a recorded demo, a hosted static demo, a keyboard-only and screen-reader pass beyond the basics.
- **Non-goals (on purpose):** location features, alerts shared between patients, risk scores or event forecasts, clinical advice, writing to FHIR, real patients, a patient-facing view, a real EHR (Epic and others), medication changes.

## Success metric
- The app launches from the launcher, reads one patient through the granted scopes, and renders the strips with all three day states.
- Across the eval's cases, the summary never states an unknown day as zero, never cites a resource it wasn't given, and never forecasts. The README shows the numbers as the run produced them.
- A reader can say, in ten seconds, whether the patient has data that can be trusted: this is checked by hand against the screenshots in the case study, not by a metric.

## Constraints
- **Time:** an honest guess of two to four days; the new parts are the launcher and the visual design, and the eval judgment.
- **Budget:** nothing for hosting in v1; a few dollars a month of LLM API use at most, with a per-run cost cap.
- **Data:** synthetic only: the cohort, plus late-sync's output or its fixture.
- **Privacy:** public patterns only; no employer code, data or names beyond what's public.
- **Patents (not legal advice):** descriptive only; no location; no pooled alerts; no risk prediction (ADR 0007).
- **Hosting:** local Docker Compose (ADR 0008).

## Quality plan
- **Tests:** unit (day-state mapping, chart data), component tests, contract test of the fixture against late-sync's shape, one Playwright test of the launch and the strips.
- **Evals (AI features):** a case set computed from the data by code; the oracle and null baselines first; deterministic checks (citations, unknown-not-zero, no forecast words and no future claims) before any judge; model runs by hand with a cost cap. Traced like fhir-over-mcp.
- **Observability:** structured logs from the summary service, traces for summary requests, metrics for the launch and summary outcomes.
- **Accessibility and performance targets:** day state is never carried by colour alone; keyboard reachable; strips readable at a glance; first render in a couple of seconds on the local stack.
- **Security basics:** public SMART client with PKCE, read scopes only, the LLM key only in the summary service, no PHI-shaped data besides synthetic, gitleaks.
- **CI/CD:** lint, types, unit, component, contract, the no-model evals and gitleaks on every PR. No deploy in v1.

## Depth target
Target rung: 3 (engineered). Where it stands (2026-12-24): all six build-stack slices are built, with tests and CI (Python, app, a Compose launch test, secret scan), evals, logs, traces and counters in the summary service, and ADRs 0001 to 0018. It is not deployed: there is no hosted demo and no tagged release, so it is not shown as live anywhere (ADR 0008). Whether that counts as rung 3 is Dan's call; this file does not claim it. The usual "deployed" part is replaced in v1 by a one-command local stack (ADR 0008).

## Build stack (in order)
1. The stack and the launch: Compose with HAPI and the launcher, a blank app that launches and reads the patient.
2. The fixture and the strips.
3. Lung function, the detail view and accessibility.
4. The summary service and its evals.
5. Real late-sync output in place of the fixture, when it exists.
6. Observability, README, case study.
