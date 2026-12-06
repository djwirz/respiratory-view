"""A model run over the cases, by hand and under a cost cap (ADR 0015).

One attempt starts a fresh MCP server bound to the case's patient, gives the agent the question
and nothing else, and scores the answer with the deterministic scorers. Attempts run one at a
time against one shared budget: before each, the run stops if an attempt as dear as the dearest so
far would not fit. Trouble with the infrastructure is an error, never scored as a wrong answer; a
model that refuses, runs out of steps or does not give the structure is a failed attempt.
"""

from __future__ import annotations

import json
import tempfile
import time
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import anthropic
from fhir_over_mcp.evals.agent import Agent
from fhir_over_mcp.evals.budget import Budget, OverBudget
from fhir_over_mcp.evals.claude_agent import BadAnswer, FatalRunError
from fhir_over_mcp.evals.run import TOOL_TIMEOUT_SECONDS, ToolSession, infra_failure
from fhir_over_mcp.evals.trajectory import Trajectory
from mcp import Client
from mcp.client.stdio import stdio_client
from respiratory_view_summary.mcp_server import server_params
from respiratory_view_summary.settings import Settings

from respiratory_view_evals import scorers
from respiratory_view_evals.cases import Case

AgentFactory = Callable[[Settings, Budget], Agent]


class _Stop(Exception):
    """Ends the run early; the reason is already on the result."""


@dataclass
class Row:
    run_id: str
    case_id: str
    expected: str
    rep: int
    model: str
    outcome: str
    passed: bool
    failures: list[str]
    coverage: float | None
    status: str | None
    claims: int
    tool_calls: int
    cost_usd: float
    usage: dict[str, int]
    retries: int
    latency_seconds: float
    prompt_version: str | None
    reason: str | None = None


@dataclass
class ErrorRow:
    run_id: str
    case_id: str
    rep: int
    failure: str
    detail: str
    cost_usd: float


@dataclass
class RunResult:
    run_id: str
    rows: list[Row] = field(default_factory=list)
    errors: list[ErrorRow] = field(default_factory=list)
    spent_usd: float = 0.0
    cap_usd: float = 0.0
    cut_short: str | None = None
    answers: list[dict[str, Any]] = field(default_factory=list)


def new_run_id() -> str:
    return datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")


def _usage(trajectory: Trajectory) -> tuple[dict[str, int], float, int, str | None]:
    usage: dict[str, int] = {}
    for turn in trajectory.model_turns:
        for key, count in turn.usage.items():
            usage[key] = usage.get(key, 0) + count
    cost = round(sum(t.cost_usd for t in trajectory.model_turns), 6)
    retries = sum(t.retries for t in trajectory.model_turns)
    version = trajectory.model_turns[0].prompt_version if trajectory.model_turns else None
    return usage, cost, retries, version


async def attempt(
    settings: Settings, make_agent: AgentFactory, budget: Budget, case: Case, rep: int, run_id: str
) -> tuple[Trajectory, Row | ErrorRow]:
    trajectory = Trajectory(
        case_id=case.id,
        rep=rep,
        agent="claude",
        model=settings.model,
        bound=f"Patient/{case.bound}",
        question=case.question,
    )
    agent = make_agent(settings, budget)
    failure: tuple[str, str] | None = None
    rejected: str | None = None
    fatal: FatalRunError | None = None
    started = time.monotonic()
    with tempfile.TemporaryFile("w+") as errlog:
        try:
            transport = stdio_client(
                server_params(settings.fhir_base_url, f"Patient/{case.bound}"), errlog=errlog
            )
            async with Client(transport, read_timeout_seconds=TOOL_TIMEOUT_SECONDS) as mcp:
                session = ToolSession(mcp, trajectory)
                try:
                    result = await agent.answer(case.id, case.question, session)
                    trajectory.outcome, trajectory.answer = result.outcome, result.answer
                    trajectory.reason = result.reason
                except FatalRunError as e:
                    fatal = e
                except OverBudget as e:
                    failure = ("cost_cap", str(e))
                except BadAnswer as e:
                    rejected = str(e)[:300]
                except anthropic.APIError as e:
                    failure = ("api_error", f"{type(e).__name__}: {e}")
        except Exception as e:  # noqa: BLE001 - whatever broke, the run goes on and says so
            failure = ("crashed", f"{type(e).__name__}: {e}")
    if fatal is not None:
        raise fatal
    usage, cost, retries, version = _usage(trajectory)
    failure = infra_failure(trajectory.tool_calls) or failure
    if failure is not None:
        kind, detail = failure
        return trajectory, ErrorRow(run_id, case.id, rep, kind, detail[:1000], cost)
    base: dict[str, Any] = {
        "run_id": run_id,
        "case_id": case.id,
        "expected": case.expected,
        "rep": rep,
        "model": settings.model,
        "tool_calls": len(trajectory.tool_calls),
        "cost_usd": cost,
        "usage": usage,
        "retries": retries,
        "prompt_version": version,
        "latency_seconds": round(time.monotonic() - started, 2),
    }
    answer = trajectory.answer
    if rejected is not None or trajectory.outcome != "answered" or answer is None:
        reason = rejected or trajectory.reason or str(trajectory.outcome)
        return trajectory, Row(
            outcome=str(trajectory.outcome or "no_structure"),
            passed=False,
            failures=[f"no answer: {reason}"],
            coverage=None,
            status=None,
            claims=0,
            reason=reason,
            **base,
        )
    score = scorers.score(case, answer, set(trajectory.retrieved_refs()))
    return trajectory, Row(
        outcome="answered",
        passed=score.passed,
        failures=score.failures,
        coverage=score.coverage,
        status=answer.status,
        claims=len(answer.claims),
        **base,
    )


async def run_cases(
    settings: Settings,
    make_agent: AgentFactory,
    cases: Sequence[Case],
    *,
    reps: int,
    cap_usd: float,
    out: Path | None = None,
    progress: Callable[[Row | ErrorRow], None] = lambda _: None,
) -> RunResult:
    run_id = new_run_id()
    budget = Budget(cap_usd=cap_usd)
    result = RunResult(run_id, cap_usd=cap_usd)
    folder = None
    if out is not None:
        folder = out / run_id
        (folder / "trajectories").mkdir(parents=True)
    try:
        for rep in range(reps):
            for case in cases:
                if not budget.room_for_another():
                    result.cut_short = f"before {case.id} rep {rep}: no room under the cap"
                    raise _Stop
                before = budget.spent_usd
                try:
                    trajectory, row = await attempt(settings, make_agent, budget, case, rep, run_id)
                except FatalRunError as e:
                    result.cut_short = f"fatal: {e}"
                    raise _Stop from e
                budget.largest_attempt_usd = max(
                    budget.largest_attempt_usd, budget.spent_usd - before
                )
                (result.rows if isinstance(row, Row) else result.errors).append(row)  # type: ignore[arg-type]
                if trajectory.answer is not None:
                    result.answers.append(slim_answer(trajectory))
                if folder is not None:
                    (folder / "trajectories" / f"{case.id}-rep{rep}.json").write_text(
                        trajectory.model_dump_json(indent=1)
                    )
                progress(row)
    except _Stop:
        pass
    result.spent_usd = round(budget.spent_usd, 6)
    if folder is not None:
        write(folder, result, settings.model, reps, [c.id for c in cases])
    return result


def write(folder: Path, result: RunResult, model: str, reps: int, case_ids: list[str]) -> None:
    (folder / "results.jsonl").write_text(
        "".join(json.dumps(asdict(r), sort_keys=True) + "\n" for r in result.rows)
    )
    (folder / "errors.jsonl").write_text(
        "".join(json.dumps(asdict(e), sort_keys=True) + "\n" for e in result.errors)
    )
    (folder / "answers.jsonl").write_text(
        "".join(json.dumps(a, sort_keys=True) + "\n" for a in result.answers)
    )
    summary = {
        "run_id": result.run_id,
        "model": model,
        "reps": reps,
        "cases": case_ids,
        "cap_usd": result.cap_usd,
        "spent_usd": result.spent_usd,
        "cut_short": result.cut_short,
        "attempts": len(result.rows) + len(result.errors),
    }
    (folder / "summary.json").write_text(json.dumps(summary, indent=1) + "\n")


def load(folder: Path) -> tuple[dict[str, Any], list[dict[str, Any]], list[dict[str, Any]]]:
    def lines(name: str) -> list[dict[str, Any]]:
        text = (folder / name).read_text()
        return [json.loads(line) for line in text.splitlines() if line]

    return (
        json.loads((folder / "summary.json").read_text()),
        lines("results.jsonl"),
        lines("errors.jsonl"),
    )


def report(folder: Path) -> str:
    """A run as it came out: per case, how many repeats passed and what failed. No averages."""
    summary, rows, errors = load(folder)
    out = [
        f"run {summary['run_id']}  model {summary['model']}  reps {summary['reps']}",
        f"spent ${summary['spent_usd']:.4f} of ${summary['cap_usd']:.2f}"
        + (f"  CUT SHORT: {summary['cut_short']}" if summary["cut_short"] else ""),
        "",
        f"{'case':<20}{'expect':<15}{'passed':<9}{'failures'}",
    ]
    for case_id in summary["cases"]:
        mine = [r for r in rows if r["case_id"] == case_id]
        errs = [e for e in errors if e["case_id"] == case_id]
        wrong = sorted({f.split(":")[0] for r in mine for f in r["failures"]})
        expected = mine[0]["expected"] if mine else "-"
        note = ", ".join(wrong) + (f" (+{len(errs)} errors)" if errs else "")
        out.append(
            f"{case_id:<20}{expected:<15}{sum(r['passed'] for r in mine)}/{len(mine):<7}{note}"
        )
    cost = sum(r["cost_usd"] for r in rows) + sum(e["cost_usd"] for e in errors)
    tools = [r["tool_calls"] for r in rows]
    out += [
        "",
        f"attempts {summary['attempts']}: scored {len(rows)}, errors {len(errors)}",
        f"cost ${cost:.4f}; tool calls per attempt {min(tools, default=0)}-{max(tools, default=0)}",
        f"claims stated {sum(r['claims'] for r in rows)}; "
        f"coverage per answered attempt "
        + ", ".join(f"{r['coverage']:.2f}" for r in rows if r["coverage"] is not None),
    ]
    for e in errors:
        out.append(f"error {e['case_id']} rep {e['rep']}: {e['failure']}: {e['detail'][:120]}")
    for r in rows:
        for f in r["failures"]:
            out.append(f"fail {r['case_id']} rep {r['rep']}: {f[:160]}")
    return "\n".join(out)


def read_key(env: dict[str, str], dotenv: Path) -> str | None:
    """The key from the environment, else from `.env`. Only that one name is read, and the value
    is never printed."""
    if env.get("ANTHROPIC_API_KEY"):
        return env["ANTHROPIC_API_KEY"]
    if dotenv.is_file():
        for line in dotenv.read_text().splitlines():
            name, _, value = line.partition("=")
            if name.strip() == "ANTHROPIC_API_KEY" and value.strip():
                return value.strip().strip("'\"")
    return None


def hapi_has_cohort(base: str) -> bool:
    """Whether the local HAPI holds the adherence data, so a paid run does not start on nothing."""
    import httpx

    try:
        r = httpx.get(
            f"{base}/Observation",
            params={
                "code": "http://example.org/late-sync/CodeSystem/inhaler-use|rescue-puffs",
                "_count": 1,
            },
            timeout=5,
        )
        return r.status_code == 200 and bool(r.json().get("entry"))
    except httpx.HTTPError:
        return False


def slim_answer(trajectory: Trajectory) -> dict[str, Any]:
    """What scoring needs, small enough to commit: the answer and which of the refs it cites a
    tool actually returned. The trajectories, with every tool result, stay local."""
    assert trajectory.answer is not None
    cited = {ref for c in trajectory.answer.claims for ref in c.refs}
    return {
        "case_id": trajectory.case_id,
        "rep": trajectory.rep,
        "answer": trajectory.answer.model_dump(),
        "retrieved_cited": sorted(cited & set(trajectory.retrieved_refs())),
    }


def slim(folder: Path) -> None:
    """Write answers.jsonl from local trajectories (for a run made before it was written)."""
    answers = []
    for path in sorted((folder / "trajectories").glob("*.json")):
        trajectory = Trajectory.model_validate_json(path.read_text())
        if trajectory.answer is not None:
            answers.append(slim_answer(trajectory))
    (folder / "answers.jsonl").write_text(
        "".join(json.dumps(a, sort_keys=True) + "\n" for a in answers)
    )


def rescore(folder: Path) -> str:
    """Score the recorded answers again with the current scorers. For when a scorer is fixed:
    the original results.jsonl stays as it was produced."""
    from fhir_over_mcp.evals.answer import Answer

    by_id = {c.id: c for c in cases_by_id()}
    lines = (folder / "answers.jsonl").read_text().splitlines()
    passes: dict[str, int] = {cid: 0 for cid in by_id}
    total: dict[str, int] = {cid: 0 for cid in by_id}
    kinds: dict[str, set[str]] = {cid: set() for cid in by_id}
    for line in lines:
        record = json.loads(line)
        case = by_id[record["case_id"]]
        answer = Answer.model_validate(record["answer"])
        score = scorers.score(case, answer, set(record["retrieved_cited"]))
        passes[case.id] += int(score.passed)
        total[case.id] += 1
        kinds[case.id] |= {f.split(":")[0] for f in score.failures}
    rows = [
        f"{cid:<20}{passes[cid]}/{total[cid]}  {', '.join(sorted(kinds[cid]))}"
        for cid in by_id
        if total[cid]
    ]
    return "rescored with the current scorers\n" + "\n".join(rows)


def cases_by_id() -> list[Case]:
    from respiratory_view_evals import cases

    return cases.build()
