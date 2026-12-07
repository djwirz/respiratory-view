#!/usr/bin/env bash
# One command to see the whole demo locally: the stack, the cohort, an early late-sync export,
# and a launch link. Then one command loads a later export so you can watch late data land.
# Needs Docker and uv. No model key is needed (the summary box says "unavailable" without one).
set -euo pipefail
cd "$(dirname "$0")/.."

PATIENT=6fb2a51e-fae8-eea6-d879-27fe6dc70a35
EARLY=2026-09-15
LATER=2026-10-22
FHIR=http://localhost:8082/fhir

docker compose up -d --build
echo "Waiting for HAPI (it takes a minute)..."
until curl -sf "$FHIR/metadata" >/dev/null; do sleep 5; done

uv sync --quiet
uv run load-cohort
uv run load-adherence --as-of "$EARLY"

# The launch code is the base64url of a JSON array: patient id second, encounter "NONE" fourth.
CODE=$(python3 - "$PATIENT" <<'PY'
import base64, json, sys
payload = [0, sys.argv[1], "", "NONE", 0, 0, 0, "", "", "", "", "", "", "", 0, 1, ""]
print(base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode().rstrip("="))
PY
)
echo
echo "Open: http://localhost:4000/launch.html?iss=http%3A%2F%2Flocalhost%3A8091%2Fv%2Fr4%2Ffhir&launch=$CODE"
echo "This is the record as late-sync knew it on $EARLY."
echo
echo "Then load a later export and press 'Refresh data' in the app:"
echo "  uv run load-adherence --as-of $LATER"
echo "Changed days are marked 'updated', and the last sync moves."
