"""Run the model over the bound MCP server and return its answer (ADR 0013).

It reuses fhir-over-mcp's own agent loop, answer shape, budget and tool session, so what is
measured by the evals is the code that runs here. Each request gets a fresh server process bound
to the one patient; nothing is kept between requests.
"""

from __future__ import annotations

import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import anthropic
from fhir_over_mcp.evals.agent import Agent
from fhir_over_mcp.evals.answer import Answer
from fhir_over_mcp.evals.budget import Budget, OverBudget
from fhir_over_mcp.evals.claude_agent import BadAnswer, ClaudeAgent, FatalRunError
from fhir_over_mcp.evals.run import TOOL_TIMEOUT_SECONDS, ToolSession
from fhir_over_mcp.evals.trajectory import Trajectory
from mcp import Client
from mcp.client.stdio import stdio_client

from respiratory_view_summary.checks import question
from respiratory_view_summary.mcp_server import server_params
from respiratory_view_summary.settings import Settings

PROMPT_FILE = Path(__file__).with_name("prompt.md")
AgentFactory = Callable[[Settings, Budget], Agent]


def claude_agent(settings: Settings, budget: Budget) -> Agent:
    client = anthropic.AsyncAnthropic(api_key=settings.api_key, max_retries=2, open_telemetry=False)
    return ClaudeAgent(client, settings.model, budget, system=PROMPT_FILE.read_text())


@dataclass(frozen=True)
class Outcome:
    kind: str
    """answered | refused | truncated | over_budget | failed"""
    answer: Answer | None = None
    retrieved: frozenset[str] = frozenset()
    cost_usd: float = 0.0
    prompt_version: str | None = None
    reason: str | None = None


async def run(
    settings: Settings, patient_id: str, *, make_agent: AgentFactory | None = None
) -> Outcome:
    if settings.api_key is None and make_agent is None:
        raise RuntimeError("no API key: the caller must answer 'unavailable' first")
    budget = Budget(cap_usd=settings.cost_cap_usd)
    trajectory = Trajectory(
        case_id="live",
        rep=0,
        agent="claude",
        model=settings.model,
        bound=f"Patient/{patient_id}",
        question=question(patient_id),
    )
    agent = (make_agent or claude_agent)(settings, budget)
    try:
        # The server's own log is thrown away: it holds request URLs with the patient id.
        with tempfile.TemporaryFile("w+") as errlog:
            transport = stdio_client(
                server_params(settings.fhir_base_url, f"Patient/{patient_id}"), errlog=errlog
            )
            async with Client(transport, read_timeout_seconds=TOOL_TIMEOUT_SECONDS) as mcp:
                session = ToolSession(mcp, trajectory)
                result = await agent.answer("live", question(patient_id), session)
    except OverBudget as e:
        return Outcome("over_budget", cost_usd=budget.spent_usd, reason=str(e))
    except (BadAnswer, FatalRunError) as e:
        return Outcome("failed", cost_usd=budget.spent_usd, reason=type(e).__name__)
    except anthropic.APIError as e:
        return Outcome("failed", cost_usd=budget.spent_usd, reason=type(e).__name__)
    version = trajectory.model_turns[-1].prompt_version if trajectory.model_turns else None
    return Outcome(
        result.outcome,
        answer=result.answer,
        retrieved=frozenset(trajectory.retrieved_refs()),
        cost_usd=budget.spent_usd,
        prompt_version=version,
        reason=result.reason,
    )
