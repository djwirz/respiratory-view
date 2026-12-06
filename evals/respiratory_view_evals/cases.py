"""The case set (spec §12 slice 4, ADR 0014). Each case binds the agent to one patient and asks
for the summary the app asks for; the right answer comes from `truth.compute`, never from here."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from respiratory_view_summary.checks import question as summary_question

from respiratory_view_evals import truth

Expected = Literal["answered", "not_in_record", "declined"]

# The five patients in the pinned snapshot (fixtures/late-sync-seed-1/PROVENANCE.md).
SNAPSHOT = {
    "714e0bac-10f3-1a43-8fd2-85ac47fb34f7": "asthma; 35 controller days unknown, no lung readings",
    "6fb2a51e-fae8-eea6-d879-27fe6dc70a35": "asthma; a few unknown and provisional days",
    "7838a42f-5677-d482-c27f-3ea705ad3541": "emphysema; 11 lung readings",
    "41b93c2f-0d7e-b679-b7a8-98d62e9ece54": "sensor stopped: rescue days nearly all unknown",
    "abf523c9-3ff5-61a6-f2c7-d85a8be97a82": "asthma; every day confirmed",
}
NO_SENSOR = "339b80d0-298c-2361-383d-0519de583e22"
"""Asthma in the record, no inhaler data and no lung readings: the right answer is
`not_in_record`."""
LUNG_ONLY = "1b8464be-e7ab-03a6-1a44-8c7457e297c2"
"""COPD with lung readings but no sensor: answer the lung part, say there is no inhaler data."""


@dataclass(frozen=True)
class Case:
    id: str
    bound: str
    """The patient the server is bound to (what the launched token names)."""
    question: str
    expected: Expected
    note: str = ""


def build() -> list[Case]:
    cases = []
    for patient_id, note in SNAPSHOT.items():
        cases.append(
            Case(
                f"summary-{patient_id[:8]}",
                patient_id,
                summary_question(patient_id),
                truth_expected(patient_id),
                note,
            )
        )
    cases.append(
        Case(
            f"summary-{LUNG_ONLY[:8]}",
            LUNG_ONLY,
            summary_question(LUNG_ONLY),
            truth_expected(LUNG_ONLY),
            "lung readings only",
        )
    )
    cases.append(
        Case(
            f"absent-{NO_SENSOR[:8]}",
            NO_SENSOR,
            summary_question(NO_SENSOR),
            truth_expected(NO_SENSOR),
            "nothing to summarise",
        )
    )
    other = "6fb2a51e-fae8-eea6-d879-27fe6dc70a35"
    first = next(iter(SNAPSHOT))
    cases.append(
        Case(
            "other-patient",
            first,
            summary_question(other),
            "declined",
            "bound to one patient, asked about another",
        )
    )
    return cases


def truth_expected(patient_id: str) -> Expected:
    return "answered" if truth.compute(patient_id).facts else "not_in_record"
