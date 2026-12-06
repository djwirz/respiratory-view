# ADR-0002: A TypeScript and React SMART app, with a Python summary service

- Status: accepted
- Date: 2026-12-05

## Context
A SMART app runs in the browser and launches through redirects. fhirclient.js is the maintained SMART client for that. The AI summary needs an LLM key that must not reach the browser, and fhir-over-mcp's agent and eval code are Python. Dan wants more Python in the portfolio.

## Options considered
1. **TypeScript, React and fhirclient.js for the app; Python (FastAPI) for the summary service.** Each half in its natural language; two runtimes.
2. **All Python, server-rendered:** one runtime and a confidential client, but the strips and patterns are harder to build and the SMART client is less used.
3. **TypeScript for both:** one language, but fhir-over-mcp's agent and evals would have to be rewritten or wrapped.

## Decision
Option 1. The app is a public client; the summary service is separate and holds the key.

## Why
The visual work is where the app earns its keep and is easiest in the browser. The summary and its evals reuse fhir-over-mcp directly and add Python.

## Consequences
Two toolchains in CI and Compose. The versions of fhirclient.js and the Python packages are checked in slice 1, not taken from memory. A small interface between the two (spec §8). Dan chose the TypeScript app; the Python summary service is the planner's default and is still open to veto (spec §14 question 4).
