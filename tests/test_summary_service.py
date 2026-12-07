"""The service's own rules, with the launcher and the model faked: who may ask, which patient it
binds, what it withholds. No network and no key."""

from __future__ import annotations

import json
from typing import Any

import httpx
from fastapi.testclient import TestClient
from fhir_over_mcp.evals.answer import Answer, Claim
from respiratory_view_summary import agent
from respiratory_view_summary.app import create_app
from respiratory_view_summary.settings import Settings

PATIENT = "714e0bac-10f3-1a43-8fd2-85ac47fb34f7"
OBS = "Observation/adh-rescue-714e0bac-10f3-1a43-8fd2-85ac47fb34f7-2026-09-01"


def launcher(body: dict[str, object], status: int = 200) -> httpx.AsyncClient:
    def handle(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer tok"
        assert request.content == b"token=tok"
        return httpx.Response(status, json=body)

    return httpx.AsyncClient(transport=httpx.MockTransport(handle))


ACTIVE = {"active": True, "scope": "launch patient/Observation.read", "patient": PATIENT}


class Spy:
    def __init__(self, outcome: agent.Outcome) -> None:
        self.outcome = outcome
        self.patients: list[str] = []

    async def __call__(self, settings: Settings, patient_id: str) -> agent.Outcome:
        self.patients.append(patient_id)
        return self.outcome


def claim(
    code: str = "respiratory-view|rescue-days-used-confirmed", refs: list[str] | None = None
) -> Claim:
    return Claim(value="3", code=code, unit="days", date=None, refs=refs or [OBS])


def answered(text: str, claims: list[Claim], retrieved: set[str] | None = None) -> agent.Outcome:
    return agent.Outcome(
        "answered",
        answer=Answer(status="answered", text=text, claims=claims),
        retrieved=frozenset({OBS} if retrieved is None else retrieved),
        cost_usd=0.01,
    )


def post(
    spy: Spy, body: dict[str, object] = ACTIVE, *, key: str | None = "k", auth: str = "Bearer tok"
) -> Any:
    app = create_app(Settings(api_key=key), runner=spy, http=launcher(body))
    return TestClient(app).post("/summary", headers={"Authorization": auth}, json={"patient": "x"})


def test_it_binds_the_patient_the_launcher_names_not_one_in_the_request() -> None:
    spy = Spy(answered("Three rescue days were used.", [claim()]))
    response = post(spy)
    assert response.status_code == 200
    assert spy.patients == [PATIENT]


def test_no_token_is_refused_before_anything_runs() -> None:
    spy = Spy(answered("x", []))
    assert post(spy, auth="").status_code == 401
    assert spy.patients == []


def test_an_inactive_token_a_missing_scope_and_no_patient_are_refused() -> None:
    spy = Spy(answered("x", []))
    assert post(spy, {"active": False}).status_code == 401
    assert post(spy, {**ACTIVE, "scope": "launch"}).status_code == 403
    assert post(spy, {k: v for k, v in ACTIVE.items() if k != "patient"}).status_code == 403
    assert post(spy, {**ACTIVE, "patient": "../x"}).status_code == 403
    assert spy.patients == []


def test_without_a_key_it_says_unavailable_and_never_calls_the_model() -> None:
    spy = Spy(answered("x", []))
    body = post(spy, key=None).json()
    assert body["status"] == "unavailable"
    assert spy.patients == []


def test_over_the_cost_cap_is_unavailable() -> None:
    body = post(Spy(agent.Outcome("over_budget", cost_usd=0.3))).json()
    assert body["status"] == "unavailable"
    assert body["reason"] == "over the cost cap"


def test_a_claim_citing_something_no_tool_returned_is_dropped_and_counted() -> None:
    spy = Spy(answered("Three days.", [claim(), claim(refs=["Observation/made-up"])]))
    body = post(spy).json()
    assert body["status"] == "answered"
    assert [c["refs"] for c in body["claims"]] == [[OBS]]
    assert body["claims_dropped"] == 1


def test_a_claim_outside_the_agreed_measures_is_dropped() -> None:
    body = post(Spy(answered("Fine.", [claim(code="http://loinc.org|19926-5")]))).json()
    assert body["claims"] == []
    assert body["claims_dropped"] == 1


def test_forecast_or_advice_wording_withholds_the_whole_summary() -> None:
    body = post(Spy(answered("Use will likely rise; consider a review.", [claim()]))).json()
    assert body["status"] == "failed"
    assert body["claims"] == [] and body["text"] == ""


def test_a_failed_run_says_failed_without_detail_from_the_model() -> None:
    body = post(Spy(agent.Outcome("failed", reason="BadAnswer"))).json()
    assert body["status"] == "failed"


def test_the_key_is_never_in_a_repr_or_a_response() -> None:
    settings = Settings(api_key="sk-test-secret")
    assert "sk-test-secret" not in repr(settings)
    spy = Spy(answered("Three days.", [claim()]))
    app = create_app(settings, runner=spy, http=launcher(ACTIVE))
    response = TestClient(app).post("/summary", headers={"Authorization": "Bearer tok"})
    assert "sk-test-secret" not in json.dumps(response.json())


def test_settings_read_the_environment() -> None:
    s = Settings.from_env({"ANTHROPIC_API_KEY": "", "SUMMARY_COST_CAP_USD": "0.5"})
    assert s.api_key is None and s.cost_cap_usd == 0.5 and s.model == "claude-haiku-5-5"


def test_cors_allows_only_the_app_origin() -> None:
    app = create_app(Settings(allowed_origin="http://localhost:4000"), http=launcher(ACTIVE))
    ok = TestClient(app).options(
        "/summary",
        headers={"Origin": "http://localhost:4000", "Access-Control-Request-Method": "POST"},
    )
    bad = TestClient(app).options(
        "/summary",
        headers={"Origin": "http://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:4000"
    assert "access-control-allow-origin" not in bad.headers


# --- observability (ADR 0017) ---------------------------------------------------------------


def test_every_response_carries_a_request_id_and_the_log_line_holds_no_secret() -> None:
    import io
    import logging

    from respiratory_view_summary import telemetry

    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(telemetry.RequestJsonFormatter())
    logger = logging.getLogger("respiratory_view_summary")
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    try:
        spy = Spy(answered("Three rescue days were used.", [claim()]))
        response = post(spy)
    finally:
        logger.removeHandler(handler)
    rid = response.headers["x-request-id"]
    assert len(rid) == 32
    lines = [json.loads(line) for line in stream.getvalue().splitlines()]
    served = [line for line in lines if line["message"] == "summary request"]
    assert len(served) == 1 and served[0]["request_id"] == rid
    assert served[0]["status"] == "answered" and served[0]["claims_kept"] == 1
    text = stream.getvalue()
    assert "tok" not in text.replace("token", "") and PATIENT not in text
    assert "Three rescue days" not in text


def test_a_refused_request_still_gets_an_id_and_is_counted_as_refused() -> None:
    response = post(Spy(answered("x", [])), auth="")
    assert response.status_code == 401
    assert len(response.headers["x-request-id"]) == 32


class Recorder:
    def __init__(self) -> None:
        self.calls: list[tuple[float, dict[str, str]]] = []

    def add(self, amount: float, attributes: dict[str, str] | None = None) -> None:
        self.calls.append((amount, attributes or {}))

    record = add


def test_counters_follow_the_outcome_and_labels_hold_no_ids(monkeypatch: Any) -> None:
    from respiratory_view_summary import telemetry

    seen = {n: Recorder() for n in ("summaries", "checks_failed", "claims_dropped")}
    for name, recorder in seen.items():
        monkeypatch.setattr(telemetry, name, recorder)
    post(Spy(answered("Three days.", [claim(), claim(refs=["Observation/made-up"])])))
    post(Spy(answered("Use will likely rise.", [claim()])))
    post(Spy(answered("x", [])), auth="")
    assert [c[1] for c in seen["summaries"].calls] == [
        {"status": "answered"},
        {"status": "failed"},
        {"status": "refused"},
    ]
    assert [c[1] for c in seen["checks_failed"].calls] == [
        {"check": "grounding"},
        {"check": "wording"},
    ]
    assert [c[0] for c in seen["claims_dropped"].calls] == [1]
    for recorder in seen.values():
        assert PATIENT not in str(recorder.calls)


def test_with_no_endpoint_nothing_starts() -> None:
    from respiratory_view_summary import telemetry

    assert telemetry.setup({}) is False
