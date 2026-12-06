"""Who is asking, and for which patient (invariant 3, ADR 0013).

The browser's bearer token is checked with the launcher's introspection endpoint (RFC 7662), which
returns the patient the launch named. The patient is never taken from the request body or the
URL: the service binds the model's tools to the patient the launcher says the token is for.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

import httpx

PATIENT_ID = re.compile(r"[A-Za-z0-9\-.]{1,64}")
REQUIRED_SCOPE = "patient/Observation.read"


class AuthError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        super().__init__(detail)
        self.status = status
        self.detail = detail


@dataclass(frozen=True)
class Launched:
    patient_id: str


async def launched_patient(token: str, introspect_url: str, http: httpx.AsyncClient) -> Launched:
    try:
        # The launcher wants some valid token on the call; the one being checked will do.
        response = await http.post(
            introspect_url,
            data={"token": token},
            headers={"Authorization": f"Bearer {token}"},
            timeout=10.0,
        )
    except httpx.HTTPError as e:
        raise AuthError(503, "the launcher could not be reached") from e
    if response.status_code in (400, 401):
        raise AuthError(401, "token not accepted")
    if response.status_code != 200:
        raise AuthError(503, "the launcher could not check the token")
    body = response.json()
    if body.get("active") is not True:
        raise AuthError(401, "token not active")
    if REQUIRED_SCOPE not in str(body.get("scope", "")).split():
        raise AuthError(403, f"token lacks {REQUIRED_SCOPE}")
    patient = body.get("patient")
    if not isinstance(patient, str) or not PATIENT_ID.fullmatch(patient) or patient in (".", ".."):
        raise AuthError(403, "token names no patient")
    return Launched(patient)
