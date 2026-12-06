"""The service: `POST /summary` with the launch's bearer token (ADR 0013).

No key, or a request over its cost cap, gives a plain `unavailable` and the app's strips stand on
their own. Nothing the model said is returned unless it passed the same checks the evals run:
every claim cites a resource a tool returned, and the text has no forecast, risk or advice
wording (invariants 4 and 5). The key is never logged or returned.
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from typing import Literal

import httpx
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from respiratory_view_summary import agent
from respiratory_view_summary.auth import AuthError, launched_patient
from respiratory_view_summary.checks import CODE_PREFIX, forbidden_words
from respiratory_view_summary.settings import Settings

log = logging.getLogger("respiratory_view_summary")

Runner = Callable[[Settings, str], Awaitable[agent.Outcome]]
Status = Literal["answered", "not_in_record", "declined", "unavailable", "failed"]


class Claim(BaseModel):
    measure: str
    value: str
    unit: str | None
    date: str | None
    refs: list[str]


class SummaryResponse(BaseModel):
    status: Status
    reason: str | None = None
    text: str = ""
    claims: list[Claim] = []
    claims_dropped: int = 0
    model: str | None = None
    prompt_version: str | None = None
    cost_usd: float = 0.0


def create_app(
    settings: Settings | None = None,
    *,
    runner: Runner = agent.run,
    http: httpx.AsyncClient | None = None,
) -> FastAPI:
    cfg = settings or Settings.from_env()
    client = http or httpx.AsyncClient()
    app = FastAPI(title="Respiratory view summary", docs_url=None, redoc_url=None)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[cfg.allowed_origin],
        allow_methods=["POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/summary", response_model=SummaryResponse)
    async def summary(authorization: str | None = Header(default=None)) -> SummaryResponse:
        scheme, _, token = (authorization or "").partition(" ")
        if scheme.lower() != "bearer" or not token:
            raise HTTPException(401, "a bearer token is required")
        try:
            launched = await launched_patient(token, cfg.introspect_url, client)
        except AuthError as e:
            raise HTTPException(e.status, e.detail) from e
        if cfg.api_key is None:
            return SummaryResponse(status="unavailable", reason="no model key is configured")
        outcome = await runner(cfg, launched.patient_id)
        return shape(outcome, cfg)

    return app


def shape(outcome: agent.Outcome, cfg: Settings) -> SummaryResponse:
    """What the app may show of a model run. Anything that fails a check is withheld."""

    def respond(
        status: Status,
        *,
        reason: str | None = None,
        text: str = "",
        claims: list[Claim] | None = None,
        dropped: int = 0,
    ) -> SummaryResponse:
        return SummaryResponse(
            status=status,
            reason=reason,
            text=text,
            claims=claims or [],
            claims_dropped=dropped,
            model=cfg.model,
            prompt_version=outcome.prompt_version,
            cost_usd=round(outcome.cost_usd, 4),
        )

    if outcome.kind == "over_budget":
        return respond("unavailable", reason="over the cost cap")
    if outcome.kind != "answered" or outcome.answer is None:
        log.warning("summary failed: %s %s", outcome.kind, outcome.reason)
        return respond("failed", reason=outcome.reason or outcome.kind)
    answer = outcome.answer
    if answer.status != "answered":
        return respond(answer.status, text=answer.text)
    if words := forbidden_words(answer.text):
        log.warning("summary withheld: wording %s", words)
        return respond("failed", reason="withheld: forecast, risk or advice wording")
    kept, dropped = [], 0
    for claim in answer.claims:
        code = claim.code or ""
        grounded = bool(claim.refs) and all(r in outcome.retrieved for r in claim.refs)
        if not code.startswith(CODE_PREFIX) or not grounded:
            dropped += 1
            continue
        kept.append(
            Claim(
                measure=code.removeprefix(CODE_PREFIX),
                value=claim.value,
                unit=claim.unit,
                date=claim.date,
                refs=claim.refs,
            )
        )
    return respond("answered", text=answer.text, claims=kept, dropped=dropped)
