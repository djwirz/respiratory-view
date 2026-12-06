# ADR-0013: The summary service binds the patient from the launch token and reads through a bound MCP server

- Status: accepted
- Date: 2026-12-06

## Context
ADR 0006 puts a descriptive summary under the strips, built on fhir-over-mcp. Slice 4a builds the service. Three things were not settled: how the service knows which patient it may read (invariant 3), how it reaches the record, and what it will and will not show of what the model wrote (invariants 4 and 5).

The launcher's token is a signed JWT, and the launcher has an introspection endpoint (RFC 7662). Checked on 2026-12-06 against the pinned image: `POST /v/r4/auth/introspect` with the token as both the bearer and the `token` field returns `active`, `scope` and `patient` (the launched patient); with no bearer it returns 401, and a forged token is refused. The stdio server from fhir-over-mcp, started with `--patient`, returned that patient's Observations (with the late-sync fields from its PR #19) and refused another patient's read.

## Options considered
1. **Token introspection, then a server bound to that patient.** The browser sends only its bearer token; the service asks the launcher who it is for.
2. **The app sends the patient id.** Simple, but the browser could name any patient, so scoping would rest on the browser.
3. **The service runs its own SMART flow** and reads FHIR with the token. The most faithful to a real EHR, and a lot more to build and test for this slice.

## Decision
Option 1. `POST /summary` takes only `Authorization: Bearer <token>` and no body. The service introspects the token, requires it active with `patient/Observation.read`, and starts a fresh fhir-over-mcp server process on stdio bound to the patient the launcher returns. The patient id never comes from the request.

- **The agent** is fhir-over-mcp's own `ClaudeAgent`, `Budget`, `Answer` and tool session, so the evals measure the code that runs. The server is started by `respiratory_view_summary.mcp_server`, which builds fhir-over-mcp's `build_server` with its `PatientScope` from settings in the environment. Its own `serve` command reads a config file from its source tree, which an installed package does not have (found while building this; to be reported upstream, not fixed here).
- **The answer** is fhir-over-mcp's `Answer`. A claim's `code` is `respiratory-view|<measure>` from a fixed list the prompt names (counts of days by state per inhaler, rescue puffs and days used on confirmed days, controller doses on confirmed days, last confirmed day, latest FEV1/FVC), with `value`, `unit`, `date` and `refs`.
- **What the service withholds:** a summary whose text has forecast, risk or advice wording (a shared word check), and any claim with no ref, a ref no tool returned, or a code outside the list (counted as dropped).
- **What the app withholds:** a claim whose refs it does not hold as the right role and state, or whose number differs from what the app counts from the same days. The written text is shown only when every figure passed; otherwise the checked figures are shown with a count of those not shown.
- **Key and cost:** the Anthropic key is read only in the service's settings, never logged, returned or baked into the image. With no key the service answers `unavailable` and the strips stand alone. Each request has a cost cap (default $0.25) enforced by `Budget` before each model call.
- **Dependency:** fhir-over-mcp is pinned to the commit of its PR #19 (v0.2.0) until that is merged and tagged, then to the tag.
- **Scopes:** unchanged. The plan listed `patient/Condition.read`; the summary does not read conditions, so it is not added.

## Why
Option 1 keeps scoping out of the browser's hands and is small. Reusing fhir-over-mcp's agent means the eval method and the product are the same code. Checking in two places is deliberate: the service stops what is plainly ungrounded, and the app, which holds the days, stops what it can count differently.

## Consequences
- The service reads HAPI directly, bound to one patient; it does not carry the SMART token to the FHIR server. Scoping is the binding plus the launcher's scope check, not the token's scopes at the FHIR server. A real EHR would need the service to hold its own credentials for introspection and a token-bearing FHIR client. Not built.
- The introspection call uses the token as its own bearer, which suits the launcher's loose setup. A real authorization server would need the service's own client credentials.
- Each request starts a server process: simple and isolated, and a little slow. Acceptable for an on-demand button.
- The app is coupled to the measure list. A new measure needs a prompt change, a truth entry, a scorer case and an app check, and a prompt change needs an eval run (ADR 0006).
