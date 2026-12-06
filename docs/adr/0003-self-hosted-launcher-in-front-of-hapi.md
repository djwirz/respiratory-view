# ADR-0003: Launch through a self-hosted SMART launcher in front of HAPI

- Status: accepted
- Date: 2026-12-05

## Context
The hosted SMART Health IT launcher (launch.smarthealthit.org, version 2.0.1 when checked on 2026-12-05) offers provider EHR, patient portal, provider standalone, patient standalone and backend service launches against its own R2, R3 and R4 servers. Its patients are not this project's cohort, and late-sync's spec (§6, ADR 0008) says its output needs a server holding the cohort plus its resources. The launcher is open source (smart-launcher-v2). Its example configuration points each FHIR version at an open server, and its registration is loose: any client id, scope and redirect URI, with PKCE checked when sent. Whether `FHIR_SERVER_R4` can point at a local HAPI is the documented route but was not tested.

## Options considered
1. **Self-host smart-launcher-v2 in Compose, `FHIR_SERVER_R4` pointing at the local HAPI.** Real launch and token flow, our data, free.
2. **The hosted launcher against its own patients,** with the adherence data overlaid: the launch is real but the patient isn't.
3. **Our own minimal authorisation proxy:** more to build and defend, nothing gained.

## Decision
Option 1. The hosted launcher is used only to check the app launches somewhere real.

## Why
The point of the app is the launch of a patient whose inhaler data we hold. Only a launcher in front of our own HAPI gives both.

## Consequences
A launcher image or build to pin. If it cannot front HAPI as hoped, slice 1 stops and records what was found. A loose launcher accepts any scope, so the app's own test checks that it asks for read scopes only; what a real EHR would enforce is documented, not built.
