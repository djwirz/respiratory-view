# ADR-0008: Version one runs locally; no hosted demo

- Status: accepted
- Date: 2026-12-05

## Context
The usual target here is deployed, tested and observable. A SMART launch needs the launcher, HAPI and the app together, and free tiers sleep or are short on memory. late-sync made the same choice (its ADR 0009).

## Options considered
1. **One-command Compose, with CI and a recorded demo.**
2. **Hosted on a free tier from the start:** something to click, with budget alarms and sleeping services to manage.
3. **Kubernetes (kind):** adds a learning goal Coverage Check already meets.

## Decision
Option 1 for version one. A hosted static demo can follow with its own ADR.

## Why
The claim is that the view is honest and the launch works, which a checked local run and screenshots show.

## Consequences
The README and CI carry the demonstration. Observability beyond logs is optional and needs an endpoint (spec §10). A hosted demo would need the launcher and HAPI hosted or replaced.
