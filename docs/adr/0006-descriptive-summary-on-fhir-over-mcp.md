# ADR-0006: A descriptive summary built on FHIR over MCP, measured by evals

- Status: accepted
- Date: 2026-12-05

## Context
The roadmap calls for an AI summary built on FHIR over MCP and measured by its evals. The main risks are invented facts, unknown days described as zero, and forecasts or advice.

## Options considered
1. **Below the strips, descriptive, with refs on every claim, via fhir-over-mcp's tools bound to the patient.**
2. **Leading the page:** the same, but invites over-trust.
3. **On demand only:** safest, least to show.

## Decision
Option 1. The summary is optional: if it is unavailable or fails its checks, the strips stand alone.

## Why
Putting it under the data keeps the data primary, and fhir-over-mcp already supplies grounding, scoping and an eval method.

## Consequences
New eval cases for this app (unknown-not-zero, no forecast, claims match code-computed values) are added beside fhir-over-mcp's. Tool descriptions and the prompt are part of the system under test: a change needs an eval run. Paid runs need a cost cap and Dan's go-ahead.
