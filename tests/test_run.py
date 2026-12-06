"""The paid-run machinery, tested free: a fake agent that spends pretend money, no API."""

from __future__ import annotations

from pathlib import Path

import pytest
from fhir_over_mcp.evals.agent import AgentResult, Tools
from fhir_over_mcp.evals.answer import Answer
from fhir_over_mcp.evals.budget import Budget, OverBudget
from fhir_over_mcp.evals.trajectory import ModelTurn
from respiratory_view_evals import cases, cli, run
from respiratory_view_summary.settings import Settings

ABSENT = next(c for c in cases.build() if c.id.startswith("absent-"))
SILENT = next(c for c in cases.build() if c.id == "summary-714e0bac")


class Spender:
    """Charges the budget per attempt, like a model would, and gives a scripted answer."""

    name = "fake"
    model = "none"

    def __init__(self, budget: Budget, price: float, *, over: bool = False) -> None:
        self.budget, self.price, self.over = budget, price, over

    async def answer(self, case_id: str, question: str, tools: Tools) -> AgentResult:
        if self.over:
            raise OverBudget("cap")
        self.budget.add(self.price)
        tools.record(
            ModelTurn(
                model="m",
                stop_reason="end_turn",
                usage={"input_tokens": 10},
                cost_usd=self.price,
                retries=0,
                effort="medium",
                prompt_version="v",
                content=[],
            )
        )
        answer = Answer(status="not_in_record", text="Nothing in the record.", claims=[])
        return AgentResult("answered", answer)


def factory(price: float, *, over: bool = False) -> run.AgentFactory:
    return lambda _settings, budget: Spender(budget, price, over=over)


async def test_the_run_stops_before_an_attempt_that_would_not_fit(tmp_path: Path) -> None:
    result = await run.run_cases(
        Settings(api_key="k"), factory(0.5), [ABSENT, SILENT], reps=3, cap_usd=1.2, out=tmp_path
    )
    assert len(result.rows) == 2  # 0.5 + 0.5, and a third 0.5 would not fit under 1.2
    assert result.spent_usd == 1.0
    assert result.cut_short and "no room under the cap" in result.cut_short
    folder = tmp_path / result.run_id
    assert (folder / "summary.json").is_file() and (folder / "results.jsonl").is_file()
    assert len(list((folder / "trajectories").glob("*.json"))) == 2


async def test_a_pass_and_a_fail_are_scored_by_the_real_scorers(tmp_path: Path) -> None:
    result = await run.run_cases(
        Settings(api_key="k"), factory(0.01), [ABSENT, SILENT], reps=1, cap_usd=1, out=tmp_path
    )
    passed = {r.case_id: r.passed for r in result.rows}
    assert passed == {
        ABSENT.id: True,
        SILENT.id: False,
    }  # not_in_record is wrong for the silent one
    assert any("status" in f for r in result.rows for f in r.failures)


async def test_hitting_the_cap_mid_attempt_is_an_error_not_a_wrong_answer() -> None:
    result = await run.run_cases(
        Settings(api_key="k"), factory(0.0, over=True), [ABSENT], reps=1, cap_usd=1
    )
    assert result.rows == []
    assert [e.failure for e in result.errors] == ["cost_cap"]


async def test_report_says_what_happened_without_averaging(tmp_path: Path) -> None:
    result = await run.run_cases(
        Settings(api_key="k"), factory(0.01), [ABSENT, SILENT], reps=2, cap_usd=1, out=tmp_path
    )
    text = run.report(tmp_path / result.run_id)
    assert "2/2" in text and "0/2" in text
    assert "spent $0.0400 of $1.00" in text
    assert "fail summary-714e0bac rep 0" in text


def test_the_key_comes_from_the_environment_or_dotenv_and_only_that_name(tmp_path: Path) -> None:
    dotenv = tmp_path / ".env"
    dotenv.write_text("OTHER=nope\nANTHROPIC_API_KEY='sk-fake-from-file'\n")
    assert run.read_key({}, dotenv) == "sk-fake-from-file"
    assert run.read_key({"ANTHROPIC_API_KEY": "from-env"}, dotenv) == "from-env"
    assert run.read_key({}, tmp_path / "missing") is None
    dotenv.write_text("OTHER=nope\n")
    assert run.read_key({}, dotenv) is None


def test_a_run_is_a_dry_run_unless_spend_is_given(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("sys.argv", ["rv-eval", "run", "--max-cost", "3"])
    with pytest.raises(SystemExit) as stop:
        cli.main()
    assert stop.value.code == 0
    out = capsys.readouterr().out
    assert "dry run: nothing was sent" in out
    assert "8 cases x 3 reps = 24 attempts" in out


async def test_answers_are_kept_small_and_can_be_scored_again(tmp_path: Path) -> None:
    result = await run.run_cases(
        Settings(api_key="k"), factory(0.01), [ABSENT, SILENT], reps=1, cap_usd=1, out=tmp_path
    )
    folder = tmp_path / result.run_id
    assert (folder / "answers.jsonl").is_file()
    text = run.rescore(folder)
    assert "absent-339b80d0" in text and "1/1" in text and "summary-714e0bac" in text
