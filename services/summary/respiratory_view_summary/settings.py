"""Settings from the environment. The Anthropic key is read here and nowhere else (CLAUDE.md)."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field

DEFAULT_MODEL = "claude-haiku-5-5"
DEFAULT_CAP_USD = 0.25
"""Per request. A summary of 182 day-Observations costs cents on Haiku; this is a stop, not a
target."""


@dataclass(frozen=True)
class Settings:
    api_key: str | None = field(default=None, repr=False)
    model: str = DEFAULT_MODEL
    cost_cap_usd: float = DEFAULT_CAP_USD
    fhir_base_url: str = "http://hapi:8080/fhir"
    introspect_url: str = "http://launcher/v/r4/auth/introspect"
    allowed_origin: str = "http://localhost:4000"

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> Settings:
        e = os.environ if env is None else env
        return cls(
            api_key=e.get("ANTHROPIC_API_KEY") or None,
            model=e.get("SUMMARY_MODEL", DEFAULT_MODEL),
            cost_cap_usd=float(e.get("SUMMARY_COST_CAP_USD", DEFAULT_CAP_USD)),
            fhir_base_url=e.get("FHIR_BASE_URL", cls.fhir_base_url),
            introspect_url=e.get("LAUNCHER_INTROSPECT_URL", cls.introspect_url),
            allowed_origin=e.get("APP_ORIGIN", cls.allowed_origin),
        )
