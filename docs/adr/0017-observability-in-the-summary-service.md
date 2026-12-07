# ADR-0017: Observability in the summary service: JSON logs, a trace and counters, exported only if asked

- Status: accepted
- Date: 2026-12-07

## Context
Spec §10 asks for structured logs with a request id, an OpenTelemetry trace per summary and counters, only where an endpoint is set. fhir-over-mcp already has this pattern (its ADR 0015) and a `JsonFormatter`, and its package is already a dependency. Its `setup()` hard-codes its own service name, so it cannot be called as is.

## Options considered
1. **Logs only,** no OTel: simplest, but the spec's trace and counters, and the "same pattern as fhir-over-mcp" claim, would go unbuilt.
2. **A thin module here** that reuses fhir-over-mcp's `JsonFormatter` and mirrors its `setup()` with this service's name. Exports only if `OTEL_EXPORTER_OTLP_ENDPOINT` is set.
3. **Change fhir-over-mcp** to take a service name: a cross-repo change for ten lines.

## Decision
Option 2. `respiratory_view_summary/telemetry.py`:
- Logs are one JSON object a line on stdout, for this service and for uvicorn's own loggers, each with a `request_id` (`-` outside a request). `POST /summary` makes a uuid per request, puts it on the log line, on the span, and in an `X-Request-Id` response header that CORS exposes. A refused request gets one too.
- One span per summary (`summary.request`) with the request id, outcome and, for a refusal, the HTTP status.
- Counters: summaries by status (including `refused`), claims dropped, checks failed (by `wording`, `grounding` or `measure`), cost, and a duration histogram.
- Nothing is exported without `OTEL_EXPORTER_OTLP_ENDPOINT`; Compose passes the endpoint and headers through from the environment and leaves them empty by default. No token is read by this code.
- **Never recorded:** the bearer token, the patient id (not in logs, span attributes or metric labels), the summary text, a FHIR body. Tests check this.

## Why
It meets the spec with about 90 lines and no second implementation of the formatter. Keeping the patient id out of telemetry is a habit worth having even for synthetic data, and a test is cheap.

## Consequences
- **Launches are not counted.** The app has no backend; the launch happens in the browser. Counting it would mean adding one, which is a new decision.
- uvicorn's access log is JSON too, with the same shape but no request id (it is written after the handler returns).
- No dashboard or alert rules are built; they need a Grafana account and are cut first in spec §3. Any OTLP endpoint works if one is supplied later.
- Evals still call the agent directly, not the service, so they are not traced here; fhir-over-mcp's own telemetry covers its tool calls when its server is started with the same variables.
