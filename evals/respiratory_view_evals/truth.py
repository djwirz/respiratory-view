"""Ground truth for the summary, computed by code from the pinned fixture and the cohort.

It is written independently of the tools the agent uses: it reads the bundle files, not the
server, and applies the app's own rules (spec §5.2, ADR 0004): `final` and `amended` are
confirmed, `preliminary` is provisional, `registered` is unknown. Figures use confirmed days
only (invariant 1), so an unknown day is in no number.

A "measure" is the unit a summary claim is scored on. The prompt names the same measures.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import synthetic_cohort

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_DIR = ROOT / "fixtures" / "late-sync-seed-1"
LOINC_FEV1_FVC = "19926-5"
INHALER_USE = "http://example.org/late-sync/CodeSystem/inhaler-use"
ROLES = ("controller", "rescue")

CONFIRMED = ("final", "amended")
PROVISIONAL = ("preliminary",)
UNKNOWN = ("registered",)


@dataclass(frozen=True)
class Fact:
    measure: str
    value: str
    unit: str | None
    date: str | None
    refs: frozenset[str]
    """Every resource the figure rests on. A claim may cite some of them, never others."""


@dataclass(frozen=True)
class Truth:
    patient_id: str
    facts: dict[str, Fact] = field(default_factory=dict)
    has_adherence: bool = False
    unknown_days: dict[str, int] = field(default_factory=dict)
    """Unknown-day count per role, including zero. Used by the unknown-is-not-zero check."""

    def all_refs(self) -> frozenset[str]:
        refs: set[str] = set()
        for fact in self.facts.values():
            refs |= fact.refs
        return frozenset(refs)


def _entries(path: Path) -> list[dict[str, Any]]:
    bundle = json.loads(path.read_text())
    return [e["resource"] for e in bundle.get("entry", []) if "resource" in e]


def _role(obs: dict[str, Any]) -> str | None:
    for coding in obs.get("code", {}).get("coding", []):
        if coding.get("system") == INHALER_USE and coding.get("code", "").endswith("-puffs"):
            return str(coding["code"]).removesuffix("-puffs")
    return None


def _day(obs: dict[str, Any]) -> str:
    return str(obs["effectivePeriod"]["start"])[:10]


def _component(obs: dict[str, Any], code: str) -> int | None:
    for c in obs.get("component", []):
        if any(k.get("code") == code for k in c.get("code", {}).get("coding", [])):
            value = c.get("valueInteger")
            return int(value) if value is not None else None
    return None


def _ref(obs: dict[str, Any]) -> str:
    return f"Observation/{obs['id']}"


def _adherence_facts(observations: list[dict[str, Any]]) -> tuple[dict[str, Fact], dict[str, int]]:
    facts: dict[str, Fact] = {}
    unknown_days: dict[str, int] = {}
    for role in ROLES:
        mine = [o for o in observations if _role(o) == role]
        confirmed = [o for o in mine if o["status"] in CONFIRMED and "valueQuantity" in o]
        provisional = [o for o in mine if o["status"] in PROVISIONAL]
        unknown = [o for o in mine if o["status"] in UNKNOWN]
        unknown_days[role] = len(unknown)
        for name, group in (
            ("confirmed", confirmed),
            ("provisional", provisional),
            ("unknown", unknown),
        ):
            if group:
                facts[f"{role}-{name}-days"] = Fact(
                    f"{role}-{name}-days",
                    str(len(group)),
                    "days",
                    None,
                    frozenset(_ref(o) for o in group),
                )
        if confirmed:
            last = max(confirmed, key=_day)
            facts[f"{role}-last-confirmed-day"] = Fact(
                f"{role}-last-confirmed-day", _day(last), None, _day(last), frozenset({_ref(last)})
            )
        if role == "rescue" and confirmed:
            # Zero is a real figure on a confirmed day, so these exist even when no puff was seen.
            refs = frozenset(_ref(o) for o in confirmed)
            total = sum(int(o["valueQuantity"]["value"]) for o in confirmed)
            used = sum(1 for o in confirmed if o["valueQuantity"]["value"] > 0)
            facts["rescue-puffs-confirmed"] = Fact(
                "rescue-puffs-confirmed", str(total), "puffs", None, refs
            )
            facts["rescue-days-used-confirmed"] = Fact(
                "rescue-days-used-confirmed", str(used), "days", None, refs
            )
        if role == "controller" and confirmed:
            with_doses = [
                o
                for o in confirmed
                if _component(o, "doses-taken") is not None
                and _component(o, "doses-scheduled") is not None
            ]
            if with_doses:
                taken = sum(_component(o, "doses-taken") or 0 for o in with_doses)
                scheduled = sum(_component(o, "doses-scheduled") or 0 for o in with_doses)
                refs = frozenset(_ref(o) for o in with_doses)
                facts["controller-doses-taken-confirmed"] = Fact(
                    "controller-doses-taken-confirmed", str(taken), "doses", None, refs
                )
                facts["controller-doses-scheduled-confirmed"] = Fact(
                    "controller-doses-scheduled-confirmed", str(scheduled), "doses", None, refs
                )
    return facts, unknown_days


def _lung_fact(resources: list[dict[str, Any]]) -> Fact | None:
    lung = [
        o
        for o in resources
        if o.get("resourceType") == "Observation"
        and any(c.get("code") == LOINC_FEV1_FVC for c in o.get("code", {}).get("coding", []))
        and "valueQuantity" in o
        and "effectiveDateTime" in o
    ]
    if not lung:
        return None
    latest = max(lung, key=lambda o: str(o["effectiveDateTime"]))
    value = latest["valueQuantity"]["value"]
    return Fact(
        "fev1-fvc-latest",
        f"{value:g}" if isinstance(value, float) else str(value),
        latest["valueQuantity"].get("unit"),
        str(latest["effectiveDateTime"])[:10],
        frozenset({_ref(latest)}),
    )


def cohort_file(patient_id: str) -> Path:
    directory = Path(str(synthetic_cohort.bundle_dir()))
    matches = sorted(directory.glob(f"*-{patient_id}.json"))
    if len(matches) != 1:
        raise FileNotFoundError(f"no single cohort bundle for {patient_id}")
    return matches[0]


def compute(patient_id: str, *, fixture_dir: Path = FIXTURE_DIR) -> Truth:
    facts: dict[str, Fact] = {}
    unknown_days = {role: 0 for role in ROLES}
    adherence_path = fixture_dir / f"adherence-{patient_id}.json"
    has_adherence = adherence_path.exists()
    if has_adherence:
        observations = [r for r in _entries(adherence_path) if r["resourceType"] == "Observation"]
        facts, unknown_days = _adherence_facts(observations)
    lung = _lung_fact(_entries(cohort_file(patient_id)))
    if lung is not None:
        facts[lung.measure] = lung
    return Truth(patient_id, facts, has_adherence, unknown_days)
