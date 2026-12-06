# ADR-0005: Build against a fixture of late-sync's output shape

- Status: superseded by ADR-0009
- Date: 2026-12-05

## Context
late-sync is planned but unbuilt. Respiratory view must not wait for it, nor invent a shape that later disagrees.

## Options considered
1. **A seeded generator here that writes resources in late-sync's documented shape (spec §6),** with a contract test.
2. **Wait for late-sync's slice 6:** no drift risk, nothing to build meanwhile.
3. **Hand-written JSON examples:** fast, but too few days and states to test the strips.

## Decision
Option 1. The fixture is labelled synthetic and stands in for late-sync's output, not for sensor behaviour: it does not simulate sensors and claims nothing about how real ones behave.

## Why
It lets the app and its evals be built and tested now, and the contract test shows where the shape and late-sync's drift apart.

## Consequences
When late-sync's export exists, the fixture is replaced or kept only for tests (slice 5). The last sync mark depends on a late-sync change that has to be asked for.
