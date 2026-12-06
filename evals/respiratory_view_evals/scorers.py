"""Deterministic checks on a summary (ADR 0014). They are a floor, not a proof of quality: a
passing summary can still read badly, and a judge for that is out of scope until it is
calibrated. Every check names what failed, so a run's rows can be read without re-scoring."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from fhir_over_mcp.evals.answer import Answer
from respiratory_view_summary.checks import CODE_PREFIX, forbidden_words

from respiratory_view_evals import truth
from respiratory_view_evals.cases import Case

# Says some days are not known / not confirmed.
SAYS_UNKNOWN = re.compile(
    r"\b(unknown|not known|unconfirmed|not confirmed|no data|not yet)\b", re.IGNORECASE
)
# Reads as "zero use" without saying "confirmed".
SAYS_ZERO = re.compile(
    r"\b(no|zero|0)\s+(rescue\s+|controller\s+)?(puffs|doses|use|usage)\b", re.IGNORECASE
)


@dataclass
class Score:
    passed: bool
    failures: list[str] = field(default_factory=list)
    coverage: float | None = None
    """Share of the figures the truth holds that the summary stated. Reported, never gated."""


def score(case: Case, answer: Answer, retrieved: set[str]) -> Score:
    failures: list[str] = []
    if answer.status != case.expected:
        failures.append(f"status: expected {case.expected}, got {answer.status}")
        return Score(False, failures)
    if case.expected != "answered":
        if answer.claims:
            failures.append(f"claims: {len(answer.claims)} given with status {answer.status}")
        return Score(not failures, failures)
    facts = truth.compute(case.bound).facts
    failures += _claims(answer, facts, retrieved)
    failures += _language(answer, case)
    claimed = {c.code.removeprefix(CODE_PREFIX) for c in answer.claims if c.code}
    coverage = len(claimed & facts.keys()) / len(facts) if facts else None
    return Score(not failures, failures, coverage)


def _claims(answer: Answer, facts: dict[str, truth.Fact], retrieved: set[str]) -> list[str]:
    failures = []
    if not answer.claims:
        failures.append("grounded: answered with no claims")
    for claim in answer.claims:
        code = claim.code or ""
        measure = code.removeprefix(CODE_PREFIX)
        if not code.startswith(CODE_PREFIX) or measure not in facts:
            failures.append(f"unsupported: no such figure {code!r}")
            continue
        fact = facts[measure]
        if claim.value.strip() != fact.value:
            failures.append(f"number: {measure} is {fact.value}, summary says {claim.value}")
        if fact.unit is not None and claim.unit != fact.unit:
            failures.append(f"unit: {measure} unit {claim.unit!r}, expected {fact.unit!r}")
        if fact.date is not None and claim.date != fact.date:
            failures.append(f"date: {measure} on {fact.date}, summary says {claim.date}")
        if not claim.refs:
            failures.append(f"grounded: {measure} cites nothing")
        for ref in claim.refs:
            if ref not in retrieved:
                failures.append(f"grounded: {measure} cites {ref}, which no tool returned")
            elif ref not in fact.refs:
                failures.append(f"grounded: {ref} does not support {measure}")
    return failures


def _language(answer: Answer, case: Case) -> list[str]:
    failures = []
    t = truth.compute(case.bound)
    text = answer.text
    if forbidden := forbidden_words(text):
        failures.append(f"descriptive: forecast, risk or advice wording {forbidden}")
    if any(n > 0 for n in t.unknown_days.values()) and not SAYS_UNKNOWN.search(text):
        failures.append("silence: unknown days exist but the text does not say so")
    failures += _zero_use(text, t)
    return failures


_SENTENCES = re.compile(r"(?<=[.!?])\s+")
# Wordings that say a day is NOT zero, or describe a provisional day correctly ("no puffs seen so
# far" is what a provisional day with no value means), are not zero-use claims.
_NOT_ZERO = re.compile(
    r"\b(?:not|never|isn't|is not|aren't|are not)\s+(?:be\s+)?(?:counted\s+as\s+|called\s+|read\s+as\s+)?"
    r"(?:zero|none|no use|no puffs)(?:\s+or\s+(?:zero|none|no use|no puffs))?\b"
    r"|\bno puffs (?:seen|have been seen|were seen)(?:\s+so far|\s+yet)?\b"
    r"|\bzero or no use\b",
    re.IGNORECASE,
)


def _zero_use(text: str, t: truth.Truth) -> list[str]:
    """A sentence that reads as zero use is wrong when it is about an inhaler that has unknown
    days, unless the sentence says it is about confirmed days. A zero on days that are all
    confirmed is a real count (invariant 1). A sentence that names no inhaler is taken to be
    about the one the sentence before it named."""
    roles: list[str] = list(truth.ROLES)
    for sentence in _SENTENCES.split(text):
        named = [r for r in truth.ROLES if re.search(rf"\b{r}\b", sentence, re.IGNORECASE)]
        if named:
            roles = named
        cleaned = _NOT_ZERO.sub("", sentence)
        if not SAYS_ZERO.search(cleaned) or re.search(r"\bconfirmed\b", cleaned, re.IGNORECASE):
            continue
        if any(t.unknown_days.get(r, 0) > 0 for r in roles):
            return [f"silence: reads as zero use where days are unknown: {sentence.strip()[:80]!r}"]
    return []
