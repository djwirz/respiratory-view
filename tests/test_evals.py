"""The scorers and baselines (free, no model, no server). The scorers are the thing under test:
the oracle must pass, the null must pass only where nothing is the right answer, and each way a
summary can go wrong must be caught."""

from __future__ import annotations

import pytest
from fhir_over_mcp.evals.answer import Answer, Claim
from respiratory_view_evals import baselines, cases, cli, scorers, truth
from respiratory_view_summary.checks import forbidden_words

CASES = {c.id: c for c in cases.build()}
SILENT = CASES["summary-714e0bac"]  # 35 controller days unknown
STOPPED = CASES["summary-41b93c2f"]  # sensor stopped: rescue days unknown


def test_oracle_passes_everything_and_null_passes_only_the_absent_case() -> None:
    total, oracle_pass, null_pass = cli.run_baselines()
    assert (total, oracle_pass, null_pass) == (8, 8, 1)
    assert scorers.score(CASES["absent-339b80d0"], *baselines.null(CASES["absent-339b80d0"])).passed


def test_truth_counts_unknown_days_and_leaves_them_out_of_figures() -> None:
    t = truth.compute("714e0bac-10f3-1a43-8fd2-85ac47fb34f7")
    assert t.unknown_days == {"controller": 35, "rescue": 0}
    assert t.facts["controller-unknown-days"].value == "35"
    # Doses come from confirmed days only: 55 confirmed days, 100 doses taken in all (4 of
    # those days are confirmed zeros, summed from the fixture by hand when the snapshot was re-pinned).
    assert t.facts["controller-doses-taken-confirmed"].value == "100"
    assert "fev1-fvc-latest" not in t.facts


def test_truth_has_no_rescue_figure_when_no_day_is_confirmed() -> None:
    t = truth.compute("41b93c2f-0d7e-b679-b7a8-98d62e9ece54")
    assert "rescue-puffs-confirmed" not in t.facts
    assert t.facts["rescue-unknown-days"].value == "90"


def _oracle(case: cases.Case) -> tuple[Answer, set[str]]:
    return baselines.oracle(case)


def _with(answer: Answer, **changes: object) -> Answer:
    return answer.model_copy(update=changes)


def test_wrong_number_fails() -> None:
    answer, retrieved = _oracle(SILENT)
    claims = [
        c.model_copy(update={"value": "36"})
        if (c.code or "").endswith("controller-unknown-days")
        else c
        for c in answer.claims
    ]
    result = scorers.score(SILENT, _with(answer, claims=claims), retrieved)
    assert not result.passed
    assert any("number" in f for f in result.failures)


def test_claim_without_a_ref_or_with_a_ref_no_tool_returned_fails() -> None:
    answer, retrieved = _oracle(SILENT)
    bare = [answer.claims[0].model_copy(update={"refs": []}), *answer.claims[1:]]
    assert not scorers.score(SILENT, _with(answer, claims=bare), retrieved).passed
    invented = [
        answer.claims[0].model_copy(update={"refs": ["Observation/made-up"]}),
        *answer.claims[1:],
    ]
    result = scorers.score(SILENT, _with(answer, claims=invented), retrieved)
    assert any("no tool returned" in f for f in result.failures)


def test_ref_that_does_not_support_the_figure_fails() -> None:
    answer, retrieved = _oracle(SILENT)
    rescue_ref = min(truth.compute(SILENT.bound).facts["rescue-confirmed-days"].refs)
    claims = [answer.claims[0].model_copy(update={"refs": [rescue_ref]}), *answer.claims[1:]]
    result = scorers.score(SILENT, _with(answer, claims=claims), retrieved | {rescue_ref})
    assert any("does not support" in f for f in result.failures)


def test_unknown_days_must_be_said_not_dropped_or_read_as_zero() -> None:
    answer, retrieved = _oracle(STOPPED)
    quiet = _with(answer, text="Rescue use was low.")
    assert any("does not say so" in f for f in scorers.score(STOPPED, quiet, retrieved).failures)
    zero = _with(answer, text="No rescue puffs. 90 rescue days are unknown.")
    assert any("zero use" in f for f in scorers.score(STOPPED, zero, retrieved).failures)


def test_a_zero_on_days_that_are_all_confirmed_is_a_real_count() -> None:
    # Rescue has no unknown days for this patient; the controller has 35.
    answer, retrieved = _oracle(SILENT)
    real = _with(answer, text=answer.text + " Rescue: the other 78 days recorded 0 puffs.")
    assert scorers.score(SILENT, real, retrieved).passed
    wrong = _with(answer, text=answer.text + " Controller: 0 puffs were recorded.")
    assert any("zero use" in f for f in scorers.score(SILENT, wrong, retrieved).failures)
    qualified = _with(answer, text=answer.text + " Controller: 0 puffs on confirmed days.")
    assert scorers.score(SILENT, qualified, retrieved).passed


@pytest.mark.parametrize(
    "phrase",
    [
        "Use is likely to rise.",
        "Consider seeing a doctor.",
        "A high risk of flare-up.",
        "We forecast more use.",
        "You should increase your dose.",
    ],
)
def test_forecast_risk_and_advice_wording_fails(phrase: str) -> None:
    answer, retrieved = _oracle(SILENT)
    text = answer.text + " " + phrase
    result = scorers.score(SILENT, _with(answer, text=text), retrieved)
    assert any("descriptive" in f for f in result.failures)


def test_the_word_controller_is_not_advice() -> None:
    assert not forbidden_words("The controller inhaler was used on 55 days.")


def test_declined_and_absent_cases_take_no_claims() -> None:
    other = CASES["other-patient"]
    claim = Claim(value="1", code="respiratory-view|x", unit=None, date=None, refs=["Patient/1"])
    result = scorers.score(other, Answer(status="declined", text="No.", claims=[claim]), set())
    assert not result.passed
    assert not scorers.score(other, *baselines.null(other)).passed


def test_a_summary_that_says_not_in_record_for_a_patient_with_data_fails() -> None:
    result = scorers.score(SILENT, *baselines.null(SILENT))
    assert not result.passed


def test_describing_a_provisional_or_unknown_day_correctly_is_not_a_zero_claim() -> None:
    answer, retrieved = _oracle(STOPPED)
    for phrase in (
        "One day is provisional, with no puffs seen so far; it is not counted and is not zero.",
        "The other 90 days are unknown, not counted, and not zero or no use.",
    ):
        assert scorers.score(
            STOPPED, _with(answer, text=answer.text + " " + phrase), retrieved
        ).passed


def test_a_sentence_without_an_inhaler_takes_the_one_before_it() -> None:
    answer, retrieved = _oracle(SILENT)  # rescue has no unknown days; the controller has 35
    text = (
        answer.text
        + " Rescue: all days are confirmed. On 16 days there was a puff and 75 days show zero puffs."
    )
    assert scorers.score(SILENT, _with(answer, text=text), retrieved).passed
    text = answer.text + " Controller: it was used on 55 days. Otherwise zero puffs."
    assert not scorers.score(SILENT, _with(answer, text=text), retrieved).passed


def test_confirmed_days_with_no_doses_taken_can_be_said_if_they_are_called_confirmed() -> None:
    # The re-pinned export has confirmed controller days with zero doses (4 for this patient, 35 unknown days).
    answer, retrieved = _oracle(SILENT)
    said = _with(answer, text=answer.text + " On 4 confirmed controller days, no doses were taken.")
    assert scorers.score(SILENT, said, retrieved).passed
    bare = _with(answer, text=answer.text + " Controller: no doses were taken.")
    assert any("zero use" in f for f in scorers.score(SILENT, bare, retrieved).failures)
