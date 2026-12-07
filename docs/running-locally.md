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

`load-adherence` puts five patients' late-sync output ([fixtures/late-sync-seed-1](../fixtures/late-sync-seed-1/PROVENANCE.md)) beside the cohort. It loads the full end-of-run export. `uv run load-adherence --as-of 2026-09-15` loads the same patients as late-sync knew them on that day (days available: 2026-09-15, 2026-10-22, 2027-02-01; an unknown day lists them). To see late data land: load an early day, launch a patient, load a later day, then press Refresh data: the changed days are marked "updated" and the last sync moves. Launch one of them to see the strips: `714e0bac-10f3-1a43-8fd2-85ac47fb34f7` shows all three day states and no lung readings; `7838a42f-5677-d482-c27f-3ea705ad3541` has 11 lung readings.

| Part | Address |
|---|---|
| App | http://localhost:4000 (launch page: `/launch.html`) |
| SMART launcher | http://localhost:8091 |
| HAPI (R4) | http://localhost:8082/fhir |
| Summary service | http://localhost:8092 (`/health`) |

HAPI uses host port 8082 because late-sync's own HAPI uses 8080. HAPI keeps data in memory: after a restart, load the cohort and the adherence data again. The strips take a couple of seconds to appear.

## The summary
The summary box under the strips calls the summary service. With no key it says the summary is unavailable and the strips stand alone, which is how CI runs. To try a real summary (it spends a little money, so read the caps first), put a key in your shell or an untracked `.env` file and restart only that service:

```bash
export ANTHROPIC_API_KEY=...   # never commit it
docker compose up -d summary
```

`SUMMARY_MODEL` (default `claude-haiku-5-5`) and `SUMMARY_COST_CAP_USD` (default 0.25 a request) are set the same way. The key lives only in that container. The free checks need no key:

```bash
uv run rv-eval                                   # oracle and null baselines
uv run pytest tests/test_tools_enough.py         # a scripted reader through the real MCP server (needs the stack and the loaded data)
```

## Launching a patient
Open the launcher, set "App's Launch URL" to `http://localhost:4000/launch.html`, pick a patient and press Launch. Or build the URL: `launch.html?iss=<launcher>/v/r4/fhir&launch=<code>`, where the code is the base64url of a JSON array with the patient id second and the encounter fourth. Use `"NONE"` for the encounter: `"AUTO"` fails on this cohort ("failed to auto-select the first encounter") and `""` shows a picker. [app/e2e/launch.ts](../app/e2e/launch.ts) builds it.

## Tests
```bash
uv run pytest
cd app && npm test        # unit
cd app && npx playwright install chromium && npx playwright test   # needs the stack above
```

## One command, and telemetry
`scripts/demo.sh` brings up the stack, loads the cohort and the 2026-09-15 late-sync export, and prints a launch link for one patient and the command that loads a later export. It needs no model key.

The summary service logs one JSON object a line (with a `request_id`; each response carries `X-Request-Id`): `docker compose logs summary`. To send traces and counters somewhere, set `OTEL_EXPORTER_OTLP_ENDPOINT` (and `OTEL_EXPORTER_OTLP_HEADERS` if it needs them) in your shell or an untracked `.env`, then `docker compose up -d summary`. Nothing is sent without it. The patient id, token and summary text are never recorded ([ADR 0017](adr/0017-observability-in-the-summary-service.md)).
