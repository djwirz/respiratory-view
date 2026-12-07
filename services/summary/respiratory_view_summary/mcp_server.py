"""How the service starts fhir-over-mcp's server on stdio, bound to one patient (ADR 0013).

It runs the installed package's own `serve` command. The binding and the read-only, allowlisted
client are fhir-over-mcp's, not reimplemented here. The allowlist is exactly the one base URL the
service was configured with."""

from __future__ import annotations

import os
import sys

from mcp import StdioServerParameters


def server_params(fhir_base: str, patient_ref: str) -> StdioServerParameters:
    # The console script sits next to this interpreter, in the same virtualenv.
    serve = os.path.join(os.path.dirname(sys.executable), "fhir-over-mcp")
    return StdioServerParameters(
        command=serve,
        args=["serve", "--patient", patient_ref],
        env={"FHIR_BASE_URL": fhir_base, "FHIR_ALLOWLIST": fhir_base},
    )
