# ADR-0001: Record architecture decisions

- Status: accepted
- Date: 2026-12-05

## Context
Respiratory view is built in the open with Claude Code. Decisions made in chat are lost; decisions made silently in code are hard to review or explain later.

## Options considered
1. **ADRs in the repo**, reviewed in pull requests like code.
2. **Decisions in PR descriptions only:** no extra files, but scattered once merged.
3. **One design doc kept up to date:** easy to read, but the history of changed minds is lost.

## Decision
Option 1. Every decision that would be expensive to reverse gets a short ADR in `docs/adr/`, in the kit's format. It is written as accepted in the PR that adds it; merging is the acceptance. A merged ADR is not rewritten: a new ADR supersedes it.

## Why
Reviewers and later sessions can see why the system looks as it does, and the record of changed minds stays intact.

## Consequences
A small cost per decision; trivial choices don't need one.
