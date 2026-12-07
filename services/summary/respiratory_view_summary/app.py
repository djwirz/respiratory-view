"""The service: `POST /summary` with the launch's bearer token (ADR 0013).

No key, or a request over its cost cap, gives a plain `unavailable` and the app's strips stand on
their own. Nothing the model said is returned unless it passed the same checks the evals run:
every claim cites a resource a tool returned, and the text has no forecast, risk or advice
wording (invariants 4 and 5). The key is never logged or returned.
"""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import Awaitable, Callable
from typing import Literal

import httpx
from fastapi import FastAPI, Header, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from respiratory_view_summary import agent, telemetry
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
        expose_headers=["X-Request-Id"],
    )

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/summary", response_model=SummaryResponse)
    async def summary(
        response: Response, authorization: str | None = Header(default=None)
    ) -> SummaryResponse:
        rid = uuid.uuid4().hex
        reset = telemetry.request_id.set(rid)
        started = time.monotonic()
        status = "refused"
        result: SummaryResponse | None = None
        try:
            with telemetry.tracer.start_as_current_span("summary.request") as span:
                span.set_attribute("request.id", rid)
                try:
                    result = await handle(authorization)
                    status = result.status
                except HTTPException as e:
                    span.set_attribute("http.status_code", e.status_code)
                    e.headers = {**(e.headers or {}), "X-Request-Id": rid}
                    raise
                span.set_attribute("summary.status", status)
            response.headers["X-Request-Id"] = rid
            return result
        finally:
            seconds = time.monotonic() - started
            telemetry.summaries.add(1, {"status": status})
            telemetry.summary_seconds.record(seconds, {"status": status})
            log.info(
                "summary request",
                extra={
                    "fields": {
                        "status": status,
                        "seconds": round(seconds, 3),
                        "claims_kept": len(result.claims) if result else 0,
                        "claims_dropped": result.claims_dropped if result else 0,
                        "cost_usd": result.cost_usd if result else 0.0,
                        "model": result.model if result else None,
                        "prompt_version": result.prompt_version if result else None,
                    }
                },
            )
            telemetry.request_id.reset(reset)

    async def handle(authorization: str | None) -> SummaryResponse:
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
        log.warning(
            "summary failed", extra={"fields": {"kind": outcome.kind, "reason": outcome.reason}}
        )
        return respond("failed", reason=outcome.reason or outcome.kind)
    answer = outcome.answer
    if answer.status != "answered":
        return respond(answer.status, text=answer.text)
    if words := forbidden_words(answer.text):
        telemetry.checks_failed.add(1, {"check": "wording"})
        log.warning("summary withheld", extra={"fields": {"check": "wording", "words": words}})
        return respond("failed", reason="withheld: forecast, risk or advice wording")
    kept, dropped = [], 0
    for claim in answer.claims:
        code = claim.code or ""
        grounded = bool(claim.refs) and all(r in outcome.retrieved for r in claim.refs)
        if not code.startswith(CODE_PREFIX) or not grounded:
            dropped += 1
            telemetry.checks_failed.add(
                1, {"check": "grounding" if code.startswith(CODE_PREFIX) else "measure"}
            )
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
    telemetry.claims_dropped.add(dropped)
    telemetry.summary_cost.add(round(outcome.cost_usd, 4))
    return respond("answered", text=answer.text, claims=kept, dropped=dropped)
