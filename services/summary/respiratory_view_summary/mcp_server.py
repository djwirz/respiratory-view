"""Start fhir-over-mcp's server on stdio, bound to one patient (ADR 0013).

fhir-over-mcp's own `serve` command reads a config file from its source checkout, which an
installed package doesn't have, so this builds the same server from settings in the environment.
It is the same `build_server` and `PatientScope`: the binding and the read-only, allowlisted client
are fhir-over-mcp's, not reimplemented here."""

from __future__ import annotations

import argparse
import logging
import os
import sys

from fhir_over_mcp.config import FhirSettings
from fhir_over_mcp.fhir.client import is_allowed
from fhir_over_mcp.server.app import build_server
from fhir_over_mcp.server.scope import PatientScope
from mcp import StdioServerParameters


def server_params(fhir_base: str, patient_ref: str) -> StdioServerParameters:
    return StdioServerParameters(
        command=sys.executable,
        args=["-m", "respiratory_view_summary.mcp_server", "--patient", patient_ref],
        env={"FHIR_BASE_URL": fhir_base},
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--patient", required=True)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, stream=sys.stderr)  # stdout is the MCP wire
    base = os.environ["FHIR_BASE_URL"]
    settings = FhirSettings(base_url=base, allowlist=[base])
    if not is_allowed(settings.base_url, settings.allowlist):
        print(f"refusing to start: {base} is not allowed", file=sys.stderr)
        return 2
    try:
        scope = PatientScope(args.patient)
    except ValueError as e:
        print(f"refusing to start: --patient is {e}", file=sys.stderr)
        return 2
    build_server(settings, scope=scope).run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
