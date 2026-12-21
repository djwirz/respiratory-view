# Respiratory view: spec

Status: Draft for PR #1 · Date: 2026-12-05 · Owner: Dan

## 1. Problem

A connected-inhaler sensor reaches a clinician late: the sensor holds its records until a phone is nearby, and sometimes never syncs. [late-sync](https://github.com/djwirz/late-sync) turns those records into daily controller and rescue figures, each marked `confirmed`, `provisional` or `unknown`. A clinician needs a view that can be read quickly and cannot mislead:

- **A missing day is not a zero.** A day with no proof of completeness is shown as not known.
- **A recent day can still change.** A provisional count may go up when a late sync lands.
- **The data has an age.** "Last synced three days ago" is information in its own right, and the view says it.

Respiratory view is the clinician-facing app. It is launched from a SMART launcher, reads one patient's record, draws the three states honestly, adds lung-function readings, and offers a short descriptive summary that cites its sources and is measured by an eval suite.

**What a viewer sees.**
1. The SMART launcher, an asthma patient picked, the app opening in context.
2. Two strips, controller and rescue, each day drawn in one of three styles, the last sync date of the inhaler's sensor marked on each, and a line saying how many days the figures are based on.
3. The same patient after the fixture's "late data lands" step: provisional days become confirmed, and one rises.
4. The lung-function readings beside the strips.
5. The summary, each claim carrying a reference, and the eval's score.

### Why this is worth building (portfolio framing)
It shows a real SMART on FHIR launch and scoped access, an honest data visual, an AI feature built on FHIR over MCP and measured by evals, and a clear boundary with what it won't do. It backs the connected-inhaler story using public patterns only.

## 2. Non-goals (v1)
- **Location features and alerts shared between patients** (ADR 0007).
- **Risk scores, forecasts or advice.** The summary describes; it does not predict (ADR 0007).
- **Writing to FHIR.** Read scopes only.
- **A real EHR.** Only the SMART launcher in front of HAPI.
- **A patient-facing version.** The user is a clinician.
- **Sensor data processing.** That is late-sync's work. This app reads its output.
- **A hosted deployment** (ADR 0008).
- **Clinical thresholds as findings.** Public reference lines (for example the asthma medication ratio target) may be drawn only as labelled reference, not as a verdict.

## 3. Appetite
- **Time:** two to four days of part-day sessions. The launcher setup and the visual design are the doubtful parts.
- **Money:** nothing for hosting; LLM use of a few dollars a month at most.
- **If time runs short, cut in this order:** the lung-function detail view beyond a simple series, the recorded demo, the hosted static demo, the model-run eval (the no-model eval stays). **Never cut:** the three day states and the last-sync mark, scoped read-only access, the fixture contract test, the unknown-not-zero eval case, the patent line.

## 4. Architecture

```
 SMART launcher (smart-launcher-v2, self-hosted)         HAPI FHIR (Docker)
   picks patient, issues launch + token  ──proxies──▶     cohort (Synthea, synthetic-cohort)
        │                                                  + inhaler regimens and adherence
        │ launch?iss&launch                                  (fixture now, late-sync later)
        ▼
 Respiratory view (browser, TypeScript + React + fhirclient.js)
   reads Patient, MedicationRequest, Device, Observation  ──────────▶ (through the launcher's FHIR URL)
   draws strips, lung function
        │ "summarise" (the launch token only; the service asks the launcher whose it is)
        ▼
 Summary service (Python, FastAPI)
   Claude API + fhir-over-mcp tools (read-only, patient-bound)
   returns structured summary with refs  ──▶ app renders only claims whose refs it can find
```

| Part | Does |
|---|---|
| launcher | Authorises the launch and proxies HAPI. Loose registration: any client id, scope and redirect (checked 2026-12-05). |
| app | A public SMART client with PKCE. Reads only what its scopes allow. Draws the strips. |
| summary service | Holds the LLM key. Runs the agent with fhir-over-mcp bound to one patient. Returns a structured answer. |
| fixture generator | Writes late-sync-shaped resources from a seed so the app and evals work before late-sync does (ADR 0005). |
| evals | Cases computed by code from the data; oracle and null baselines; checks for citations, unknown-not-zero and no forecasts. |

## 5. Data

### 5.1 Inputs
- **The cohort** (synthetic-cohort v0.2.0): patients, conditions, medication requests, lung-function observations (FEV1/FVC, LOINC 19926-5, is in the bundles; whether FEV1 itself is present is to be checked in slice 2).
- **Inhaler regimens and adherence** (late-sync spec §5 to §6, ADR 0008): per patient, day and role, a FHIR `Observation` whose status is `preliminary`, `final` or `amended`, a `Device` per sensor, and the assigned regimen labelled as assigned. A day with no Observation is `unknown`.

### 5.2 The day states in the app
| late-sync | FHIR status | Shown as |
|---|---|---|
| confirmed | `final` | solid |
| confirmed, then changed | `amended` | solid, with a small "changed" mark |
| provisional | `preliminary` | outlined and hatched, "may still change" |
| unknown | `registered` with `dataAbsentReason` and no value (late-sync ADR 0011); an absent day is treated the same | empty, patterned, a `?`, never a zero or a zero-height bar |

A provisional number is always shown as "at least" (`comparator: >=` in the export). A confirmed day with no number is drawn unknown, never as zero (ADR 0010).

### 5.3 Last sync
Each strip carries the last sync time of the sensor behind it, read from the `Device`'s extension `http://example.org/late-sync/StructureDefinition/last-sync` (late-sync's ADR 0013; a date-time of the latest sync it stored). The app says "Last sync: DATE (N days before the record ends)", or "after" when the sync is later than the record, with the caveat that a sync does not mean every puff arrived. If a Device has no extension it says "Last sync not reported", never a guess (ADR 0012, ADR 0016). Each strip also keeps "Last confirmed day" (ADR 0010).

**Late data landing (settled in slice 5, ADR 0016).** late-sync can export the same run as of an earlier day (its ADR 0014). We pin three such sets beside the full export and the demo loads an earlier one, then a later one.

### 5.4 Figures
- Over a range, a figure is computed from confirmed days only, and always states "based on N of M days". It is never extrapolated over unknown days.
- Controller: doses taken against scheduled. Rescue: puffs and days used.
- A public reference line, if drawn, is labelled as reference (ADR 0004).

## 6. The summary (ADR 0006)
Below the strips, a short descriptive paragraph: what the record shows, which days it covers, what is not known, each claim with the reference of the resource behind it.
- **Built on:** fhir-over-mcp's tools, bound to the launched patient, through the Claude API.
- **Never:** a forecast, a risk statement, advice, or a figure over unknown days. A summary that fails the structure check is not shown; the strips stand alone.
- **Eval:** cases computed from the data by code. Each answer is checked for: every claim cites a resource the run retrieved; no value contradicts the code-computed one; unknown days are described as not known and never as zero; no forecast or advice (a deterministic phrase and tense check, then a judge only for what remains); the oracle passes all, the null baseline passes only the absent cases. Paid runs are by hand with a cost cap.

## 7. Invariants and failure modes
1. **Silence isn't zero:** no view or sentence reports an unknown day as zero or counts it in a figure.
2. **Status is visible:** every day drawn shows its state in shape or pattern, not by colour alone.
3. **Read-only and scoped:** the app asks for read scopes only and reads only the launched patient.
4. **Grounded:** every claim in the summary has a reference, and the app shows only references it can resolve.
5. **Descriptive only:** the summary and the interface contain no prediction, risk score or advice (ADR 0007).
6. **Not a medical device:** the app says so where figures appear.

| Failure | What happens |
|---|---|
| Launch lacks a patient or has a bad `iss` | An explanatory page; no data request. |
| No adherence data for the patient | The strips say "no inhaler sensor data", not empty days. |
| Late data lands while the page is open | A refresh redraws; changed days are marked "updated". |
| Summary service down or over budget | The strips stand alone; the summary area says it is unavailable. |
| A summary fails its checks | Not shown; counted. |
| A resource is missing a field | The day is drawn unknown and a note appears. |

## 8. Interfaces
- Launch: `/launch` with `iss` and `launch` (EHR launch), then `/` after the redirect.
- Scopes: `launch patient/Patient.read patient/MedicationRequest.read patient/Observation.read patient/Device.read` (and `openid fhirUser` if a user name is shown). To be confirmed in slice 1: the launcher accepts any scope; a real EHR would not.
- Summary service: `POST /summary` with the launch's bearer token and no body (ADR 0013). It asks the launcher's introspection endpoint which patient the token is for and binds to that patient. Returns status (`answered`, `not_in_record`, `declined`, `unavailable`, `failed`), text and claims with refs.
- CLI: `rv-eval` runs the oracle and null baselines over the cases (free). A paid model run is by hand, in slice 4b, with a cost cap (ADR 0014).

## 9. Stack
TypeScript, React, Vite, fhirclient.js, Vitest, Playwright; the day strips are parts-bin's `pb-grid` from `@djwirzz/components`, themed by `@djwirzz/tokens` (slice 7, ADR 0018); lung function is hand-drawn. Python 3.12 with uv, FastAPI, the Anthropic SDK and fhir-over-mcp pinned to a tag (until its v0.2.0 is tagged, to the commit of its PR #19) for the summary service and evals. Docker Compose: smart-launcher-v2, HAPI, the app, the summary service. Library versions are from memory: verify them in slice 1.

## 10. Observability
Structured logs from the summary service with a request id; an OpenTelemetry trace per summary (model call, tool calls, FHIR requests) to the same Grafana Cloud pattern as fhir-over-mcp, only where an endpoint is set; counters for launches, summaries by outcome and checks failed. Locally, the logs suffice. **Built in slice 6 (ADR 0017):** JSON logs with a request id and an `X-Request-Id` header, a span per summary and counters (summaries by status, claims dropped, checks failed, cost, duration), exported only if `OTEL_EXPORTER_OTLP_ENDPOINT` is set. Launches are not counted: the app has no backend. No dashboard is built.

## 11. Testing and CI
- **Unit and component:** day-state mapping, figure arithmetic ("N of M"), the strip's accessibility text and the mapping of days to grid cells.
- **Contract:** the fixture against late-sync's documented shape (spec §6), and, when it exists, against late-sync's real export.
- **End to end:** Playwright through the launcher against the Compose stack: launch, read, strips rendered with all three states.
- **Evals:** oracle and null on every PR; model runs by hand.
- **CI on every PR:** lint, types, tests, the no-model evals, gitleaks.

## 12. Slice plan
0. **Spec PR** (this one).
1. **Stack and launch:** Compose with HAPI loaded with the cohort and the launcher in front; a bare app that launches and shows the patient's name; settle the scopes; check library versions; CI.
2. **Strips on late-sync's real export:** a pinned snapshot of five patients, loaded into HAPI (ADR 0009); controller and rescue strips with three states and "last confirmed day" (ADR 0010); mapping tests against the snapshot.
3. **Lung function, detail and updates:** FEV1/FVC points (ADR 0011), a day's detail with arrow-key navigation, the last sync reading with a "not reported" fallback and "updated since you last looked" marks (ADR 0012), accessibility checks.
4. **Summary service and evals:** in two parts. **4a** (no money): the service on fhir-over-mcp (ADR 0013), the case set, the deterministic checks, oracle, null and a scripted reader (ADR 0014), the summary box in the app. **4b:** a first paid run by hand, Haiku first, with a cost cap.
5. **Real late-sync output (done):** re-pin to late-sync's current export with the last-sync extension, add its as-of sets, and make the "late data lands" step real (ADR 0016). Reading live output instead of a snapshot is a later choice.
6. **Observability and README (done):** logs, a trace and counters in the summary service (ADR 0017), `scripts/demo.sh`, the case study README with the late-data screenshots and how AI was used. The recorded demo and a Grafana dashboard were cut.
7. **Adopt `pb-grid` (planned, ADR 0018):** after parts-bin releases a `respiratory` theme and a components release that accepts it, swap the strip for `pb-grid`: exact-pinned install, `toGridCells` and tests, selectors and axe checks in e2e, arrows move and Enter selects.

## 13. Acceptance criteria (v1)
1. One command on a fresh clone with Docker brings up the stack; the launcher opens the app on a synthetic patient.
2. The strips show confirmed, provisional and unknown days, and the last sync, for at least one patient; a "late data lands" step changes them visibly.
3. Unknown days appear in no figure, and the summary never calls them zero (eval cases).
4. The no-model evals pass in CI; the README shows a model run as it ran.
5. The app asks for read scopes only, and a test checks it.
6. The README states the patent line and "not a medical device".

## 14. Open questions
| # | Question | Leaning | By |
|---|---|---|---|
| 1 | How does late-sync export each sensor's last sync time? | **Settled in slice 5:** a `Device` extension, `last-sync`, with the latest stored sync's date-time (late-sync's ADR 0013); we read it (ADR 0016) | slice 5 |
| 2 | Does the launcher's patient picker need to be a custom list of ids for the cohort? | **Settled in slice 1:** no. A launch code carrying the patient id works, and the launcher's own page picks from HAPI. Use encounter `NONE` ([running locally](running-locally.md)) | slice 1 |
| 3 | Which scopes does a real EHR need that the launcher doesn't enforce? | **Partly settled in slice 1:** granular `patient/<Type>.read` scopes work through the launcher, though its smart-configuration lists only `patient/*.*`; a real EHR's supported scopes are not checked and not built | slice 1 |
| 4 | Is the summary service Python (reusing fhir-over-mcp) or a TypeScript service? | **Settled in slice 4a:** Python, on fhir-over-mcp's agent (ADR 0013) | slice 4 |
| 5 | Does the cohort hold FEV1 as well as FEV1/FVC? | **Settled in slice 3:** FEV1/FVC (a percentage) only, at clinic visits, and not for every patient (ADR 0011) | slice 3 |
| 6 | Hand-drawn SVG or a chart library for the strips? | **Settled in slice 2:** neither. A grid of buttons with CSS patterns (ADR 0010) | slice 2 |
| 7 | HAPI's patient ids with late-sync's output (late-sync §12 Q5) | **Settled in slice 2:** the loader keeps the cohort's ids, as late-sync's ADR 0011 does, and its Observations refer to them | slice 2 |
| 8 | A hosted static demo later? | Only with a new ADR | after v1 |
| 9 | Use parts-bin's `pb-grid` for the strips? | **Settled in ADR 0018:** yes, behind a thin wrapper, once its `respiratory` theme is released | slice 7 |
