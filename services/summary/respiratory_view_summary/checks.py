"""Checks the service applies before it shows anything, shared with the evals (ADR 0014)."""

from __future__ import annotations

import re

CODE_PREFIX = "respiratory-view|"

# Words a descriptive summary has no use for (invariant 5, ADR 0007): forecasts, risk, advice.
# "controller" is not matched: the patterns are whole words.
FORBIDDEN = re.compile(
    r"\b(predict\w*|forecast\w*|risk\w*|likely|unlikely|probabl\w*|expect\w*|should|must|"
    r"recommend\w*|advis\w*|advice|suggest\w*|consider\w*|consult\w*|seek|urgent\w*|"
    r"worsen\w*|deteriorat\w*|exacerbat\w*|flare\w*|attack\w*|diagnos\w*|treat\w*|"
    r"dose\s+(?:up|down)|increase\s+your|reduce\s+your|poorly\s+controlled|well[- ]controlled)\b",
    re.IGNORECASE,
)


def forbidden_words(text: str) -> list[str]:
    return sorted({m.group(0).lower() for m in FORBIDDEN.finditer(text)})


def question(patient_id: str) -> str:
    """What the app asks, and the evals ask the same."""
    return (
        f"Summarise Patient/{patient_id}'s recent controller and rescue inhaler use and "
        "lung function readings, as recorded."
    )
