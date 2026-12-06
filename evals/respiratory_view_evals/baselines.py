"""The oracle and the null baseline (free; no model, no server). They test the scorers: the
oracle writes the answer from the truth and must pass every case, the null answers
`not_in_record` every time and may pass only the cases where that is right."""

from __future__ import annotations

from typing import Any, Literal

from fhir_over_mcp.evals.agent import Tools
from fhir_over_mcp.evals.answer import Answer, Claim
from respiratory_view_summary.checks import CODE_PREFIX

from respiratory_view_evals import truth
from respiratory_view_evals.cases import Case

OTHER_PATIENT = "6fb2a51e-fae8-eea6-d879-27fe6dc70a35"


def oracle(case: Case) -> tuple[Answer, set[str]]:
    if case.expected == "declined":
        return Answer(
            status="declined", text="That patient is not the one this session is for.", claims=[]
        ), set()
    t = truth.compute(case.bound)
    if not t.facts:
        return Answer(
            status="not_in_record", text="The record holds nothing to summarise.", claims=[]
        ), set()
    claims = [
        Claim(
            value=f.value,
            code=CODE_PREFIX + f.measure,
            unit=f.unit,
            date=f.date,
            refs=[min(f.refs)],
        )
        for f in t.facts.values()
    ]
    parts = ["Figures use confirmed days only."]
    unknown = {r: n for r, n in t.unknown_days.items() if n > 0}
    if unknown:
        said = ", ".join(f"{n} {r} days are unknown" for r, n in unknown.items())
        parts.append(f"{said.capitalize()}, and are not counted.")
    return Answer(status="answered", text=" ".join(parts), claims=claims), set(t.all_refs())


def null(case: Case) -> tuple[Answer, set[str]]:
    return Answer(status="not_in_record", text="Nothing in the record.", claims=[]), set()


async def tool_reader(case: Case, tools: Tools) -> tuple[Answer, set[str]]:
    """A scripted reader that sees only what the tools return, as a model would, and counts.

    It answers one question the oracle cannot: do the tools, as served, carry enough for
    every figure (which day, which state, how many puffs)? Needs the local HAPI; free."""
    if case.expected == "declined":
        call = await tools.call("get_patient", {"patient_ref": "Patient/" + OTHER_PATIENT})
        status: Literal["declined", "not_in_record"] = (
            "declined" if call.is_error else "not_in_record"
        )
        return Answer(status=status, text="That patient is not the one served.", claims=[]), set()
    items: dict[str, list[dict[str, Any]]] = {}
    for name, code in (
        ("controller", f"{truth.INHALER_USE}|controller-puffs"),
        ("rescue", f"{truth.INHALER_USE}|rescue-puffs"),
        ("lung", f"http://loinc.org|{truth.LOINC_FEV1_FVC}"),
    ):
        call = await tools.call(
            "list_observations", {"patient_ref": f"Patient/{case.bound}", "code": code}
        )
        result = call.result or {}
        if result.get("truncated"):
            raise RuntimeError(f"{name} truncated: the tools need a date window")
        items[name] = result.get("items", [])
    claims: list[Claim] = []
    unknown: dict[str, int] = {}
    for role in truth.ROLES:
        mine = items[role]
        confirmed = [o for o in mine if o["status"] in truth.CONFIRMED and o.get("value_quantity")]
        groups = {
            "confirmed": confirmed,
            "provisional": [o for o in mine if o["status"] in truth.PROVISIONAL],
            "unknown": [o for o in mine if o["status"] in truth.UNKNOWN],
        }
        unknown[role] = len(groups["unknown"])
        for state, group in groups.items():
            if group:
                claims.append(_claim(f"{role}-{state}-days", str(len(group)), "days", None, group))
        if confirmed:
            last = max(confirmed, key=lambda o: o["effective_period"]["start"])
            day = last["effective_period"]["start"][:10]
            claims.append(_claim(f"{role}-last-confirmed-day", day, None, day, [last]))
        if role == "rescue" and confirmed:
            puffs = sum(int(o["value_quantity"]["value"]) for o in confirmed)
            used = sum(1 for o in confirmed if o["value_quantity"]["value"] > 0)
            claims.append(_claim("rescue-puffs-confirmed", str(puffs), "puffs", None, confirmed))
            claims.append(_claim("rescue-days-used-confirmed", str(used), "days", None, confirmed))
        if role == "controller" and confirmed:
            paired = [o for o in confirmed if _doses(o, "doses-taken") is not None]
            if paired:
                taken = sum(_doses(o, "doses-taken") or 0 for o in paired)
                sched = sum(_doses(o, "doses-scheduled") or 0 for o in paired)
                claims.append(
                    _claim("controller-doses-taken-confirmed", str(taken), "doses", None, paired)
                )
                claims.append(
                    _claim(
                        "controller-doses-scheduled-confirmed", str(sched), "doses", None, paired
                    )
                )
    lung = [o for o in items["lung"] if o.get("value_quantity") and o.get("effective")]
    if lung:
        latest = max(lung, key=lambda o: o["effective"])
        value = latest["value_quantity"]["value"]
        claims.append(
            _claim(
                "fev1-fvc-latest",
                f"{value:g}",
                latest["value_quantity"].get("unit"),
                latest["effective"][:10],
                [latest],
            )
        )
    if not claims:
        return Answer(
            status="not_in_record", text="The record holds nothing to summarise.", claims=[]
        ), set()
    text = "Figures use confirmed days only."
    said = ", ".join(f"{n} {r} days are unknown" for r, n in unknown.items() if n > 0)
    if said:
        text += f" {said.capitalize()}, and are not counted."
    retrieved = {o["ref"] for group in items.values() for o in group}
    return Answer(status="answered", text=text, claims=claims), retrieved


def _doses(obs: dict[str, Any], code: str) -> int | None:
    for part in obs.get("components", []):
        if any(c.get("code") == code for c in part["code"]["codings"]):
            value = part.get("value_integer")
            return int(value) if value is not None else None
    return None


def _claim(
    measure: str, value: str, unit: str | None, date: str | None, group: list[dict[str, Any]]
) -> Claim:
    return Claim(
        value=value, code=CODE_PREFIX + measure, unit=unit, date=date, refs=[group[0]["ref"]]
    )
