# Running locally

Needs Docker, Node 22 and uv.

```bash
docker compose up -d --build
```

HAPI takes a minute to start. Wait for `http://localhost:8082/fhir/metadata`, then load the cohort (pinned `synthetic-cohort` v0.2.0, ids kept as in fhir-over-mcp's ADR 0010):

```bash
uv run load-cohort
uv run load-adherence
```

`load-adherence` puts five patients' late-sync output ([fixtures/late-sync-seed-1](../fixtures/late-sync-seed-1/PROVENANCE.md)) beside the cohort. Launch one of them to see the strips: `714e0bac-10f3-1a43-8fd2-85ac47fb34f7` shows all three day states and no lung readings; `7838a42f-5677-d482-c27f-3ea705ad3541` has 11 lung readings.

| Part | Address |
|---|---|
| App | http://localhost:4000 (launch page: `/launch.html`) |
| SMART launcher | http://localhost:8091 |
| HAPI (R4) | http://localhost:8082/fhir |

HAPI uses host port 8082 because late-sync's own HAPI uses 8080. HAPI keeps data in memory: after a restart, load the cohort and the adherence data again. The strips take a couple of seconds to appear.

## Launching a patient
Open the launcher, set "App's Launch URL" to `http://localhost:4000/launch.html`, pick a patient and press Launch. Or build the URL: `launch.html?iss=<launcher>/v/r4/fhir&launch=<code>`, where the code is the base64url of a JSON array with the patient id second and the encounter fourth. Use `"NONE"` for the encounter: `"AUTO"` fails on this cohort ("failed to auto-select the first encounter") and `""` shows a picker. [app/e2e/launch.ts](../app/e2e/launch.ts) builds it.

## Tests
```bash
uv run pytest
cd app && npm test        # unit
cd app && npx playwright install chromium && npx playwright test   # needs the stack above
```
