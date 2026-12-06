"""Free end-to-end check against the local HAPI (skipped when it isn't up): the real MCP server,
bound to one patient over stdio, as the service starts it. A scripted reader sees only tool
output and must reach the same figures as the truth computed from the files. It proves the tools
carry what a summary needs (which day, which state, how many puffs) and that binding refuses
another patient. No model, no key, no cost."""

from __future__ import annotations

import os
import tempfile

import httpx
import pytest
from fhir_over_mcp.evals.agent import AgentResult, Tools
from fhir_over_mcp.evals.run import TOOL_TIMEOUT_SECONDS, ToolSession
from fhir_over_mcp.evals.trajectory import Trajectory
from mcp import Client
from mcp.client.stdio import stdio_client
from respiratory_view_evals import baselines, cases, scorers
from respiratory_view_summary import agent
from respiratory_view_summary.mcp_server import server_params
from respiratory_view_summary.settings import Settings

BASE = os.environ.get("RV_FHIR_BASE", "http://localhost:8082/fhir")


def _hapi_has_cohort() -> bool:
    try:
        r = httpx.get(
            f"{BASE}/Observation",
            params={
                "code": "http://example.org/late-sync/CodeSystem/inhaler-use|rescue-puffs",
                "_count": 1,
            },
            timeout=3,
        )
        return r.status_code == 200 and bool(r.json().get("entry"))
    except httpx.HTTPError:
        return False


pytestmark = pytest.mark.skipif(
    not _hapi_has_cohort(), reason="local HAPI with the cohort is not up"
)


@pytest.mark.parametrize("case", cases.build(), ids=lambda c: c.id)
async def test_a_reader_of_tool_output_reaches_the_truth(case: cases.Case) -> None:
    trajectory = Trajectory(
        case_id=case.id,
        rep=0,
        agent="reader",
        model="none",
        bound=f"Patient/{case.bound}",
        question=case.question,
    )
    with tempfile.TemporaryFile("w+") as errlog:
        transport = stdio_client(server_params(BASE, f"Patient/{case.bound}"), errlog=errlog)
        async with Client(transport, read_timeout_seconds=TOOL_TIMEOUT_SECONDS) as mcp:
            answer, retrieved = await baselines.tool_reader(case, ToolSession(mcp, trajectory))
    result = scorers.score(case, answer, retrieved)
    assert result.passed, result.failures
    assert result.coverage in (None, 1.0)


class _Reader:
    """The service's own `run`, with the scripted reader standing in for the model."""

    name = "reader"
    model = "none"

    def __init__(self, case: cases.Case) -> None:
        self.case = case

    async def answer(self, case_id: str, question: str, tools: Tools) -> AgentResult:
        answer, _ = await baselines.tool_reader(self.case, tools)
        return AgentResult("answered", answer)


async def test_the_services_run_binds_the_patient_and_collects_what_was_retrieved() -> None:
    case = next(c for c in cases.build() if c.id == "summary-714e0bac")
    settings = Settings(fhir_base_url=BASE)
    outcome = await agent.run(settings, case.bound, make_agent=lambda *_: _Reader(case))
    assert outcome.kind == "answered" and outcome.answer is not None
    assert outcome.retrieved  # refs came from real tool results
    assert all(r in outcome.retrieved for c in outcome.answer.claims for r in c.refs)
