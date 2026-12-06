# ADR-0011: Lung function as points on a time axis, with no trend and no verdicts

- Status: accepted
- Date: 2026-12-06

## Context
The cohort holds one lung-function measure, FEV1/FVC as a percentage (LOINC 19926-5), taken at clinic visits: 67 readings across the respiratory set, spread over years, and absent for some patients (spec §14 Q5, checked 2026-12-06; FEV1 on its own is not there). The adherence record covers 13 weeks. ADR 0007 keeps this app descriptive: no risk scores, no forecasts, no advice.

## Options considered
1. **Points on a time axis, a band for the adherence period, a sentence naming the latest reading and its age.** No line between points, no thresholds.
2. **A line chart with a trend line:** reads as a trajectory and invites a forecast.
3. **Shade the chart by a clinical threshold:** a public reference, but it turns a number into a verdict.

## Decision
Option 1. Each reading is a focusable point with its date and value; a patient with no readings is told "No lung-function readings in this record", not shown an empty chart. The summary sentence never uses words of judgement (a test checks).

## Why
It shows what was measured and when, and leaves the reading of it to the clinician. A connecting line or a threshold would imply continuity between visits and a judgement the app has no basis to make.

## Consequences
Readings and the inhaler data sit on one axis but are not correlated or compared by the app. If a reference line is ever added it needs its own ADR, a source, and a label as reference. Units other than the cohort's percentage are shown as given.
