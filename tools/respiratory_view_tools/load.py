"""Load the pinned synthetic cohort into the local HAPI server.

An admin step for local development and CI. It follows fhir-over-mcp's loader (its ADR 0010):
patient bundles keep Synthea's ids, so a reference means the same resource in the bundle files
and on the server. It refuses any host but the local machine.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import httpx
import synthetic_cohort

LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
DEFAULT_BASE = "http://localhost:8082/fhir"


class LoadError(Exception):
    pass


def require_local(base_url: str) -> str:
    host = (urlsplit(base_url).hostname or "").lower()
    if host not in LOCAL_HOSTS:
        raise LoadError(f"refusing to load into {base_url}: only localhost is allowed")
    return base_url.rstrip("/")


def load_order(bundle_dir: Path) -> list[Path]:
    """Hospital and practitioner bundles first: patient bundles reference them conditionally."""
    files = sorted(bundle_dir.glob("*.json"))
    shared = [
        f
        for f in files
        if f.name.endswith(("-hospitalInformation.json", "-practitionerInformation.json"))
    ]
    return shared + [f for f in files if f not in shared]


def keep_ids(bundle: dict[str, Any]) -> dict[str, Any]:
    """Turn each unconditional `POST Type` in a transaction into `PUT Type/<id>`."""
    if bundle.get("type") != "transaction":
        return bundle
    entries = []
    for entry in bundle.get("entry", []):
        request = entry.get("request", {})
        resource = entry.get("resource", {})
        if request.get("method") == "POST" and "ifNoneExist" not in request and "id" in resource:
            entry = {
                **entry,
                "request": {"method": "PUT", "url": f"{resource['resourceType']}/{resource['id']}"},
            }
        entries.append(entry)
    return {**bundle, "entry": entries}


def load_cohort(base_url: str, bundle_dir: Path, *, timeout_seconds: float = 300.0) -> int:
    base = require_local(base_url)
    files = load_order(bundle_dir)
    if not files:
        raise LoadError(f"no bundles in {bundle_dir}")
    with httpx.Client(timeout=timeout_seconds) as http:
        for path in files:
            bundle = keep_ids(json.loads(path.read_text()))
            response = http.post(
                base, json=bundle, headers={"Content-Type": "application/fhir+json"}
            )
            if response.status_code >= 300:
                raise LoadError(f"{path.name}: {response.status_code} {response.text[:500]}")
    return len(files)


def main() -> None:
    base = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_BASE
    try:
        count = load_cohort(base, Path(str(synthetic_cohort.bundle_dir())))
    except (LoadError, httpx.HTTPError) as error:
        sys.exit(f"load-cohort: {error}")
    print(f"loaded {count} bundles into {base}")


FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "late-sync-seed-1"


def load_adherence(
    base_url: str, fixture_dir: Path = FIXTURES, *, timeout_seconds: float = 300.0
) -> int:
    """PUT late-sync's per-patient bundles (devices first) into the local server. Load the cohort first."""
    base = require_local(base_url)
    files = sorted(fixture_dir.glob("adherence-*.json"))
    if not files:
        raise LoadError(f"no adherence bundles in {fixture_dir}")
    with httpx.Client(timeout=timeout_seconds) as http:
        for path in files:
            response = http.post(
                base, content=path.read_bytes(), headers={"Content-Type": "application/fhir+json"}
            )
            if response.status_code >= 300:
                raise LoadError(f"{path.name}: {response.status_code} {response.text[:500]}")
    return len(files)


def main_adherence() -> None:
    base = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_BASE
    try:
        count = load_adherence(base)
    except (LoadError, httpx.HTTPError) as error:
        sys.exit(f"load-adherence: {error}")
    print(f"loaded {count} adherence bundles into {base}")
