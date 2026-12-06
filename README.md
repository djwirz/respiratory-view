# Respiratory view

A SMART on FHIR app for clinicians that shows an asthma or COPD patient's controller and rescue inhaler use and lung-function readings, and says how much of that data has actually arrived. A day with no sync is drawn as "not known", never as zero.

**Status:** building. Design: [artifact spec](docs/artifact-spec.md), [spec](docs/spec.md) and [decisions](docs/adr/). The stack launches a patient from a SMART launcher into a bare app; the strips are not built yet. Run it: [docs/running-locally.md](docs/running-locally.md).

**Not a medical device and gives no clinical advice.** Synthetic patients only. It describes what a record shows; it does not predict risk or events, and has no location features or alerts shared between patients ([ADR 0007](docs/adr/0007-patent-awareness.md); not legal advice).

## The idea
- Launched from a self-hosted SMART launcher in front of a local HAPI server ([ADR 0003](docs/adr/0003-self-hosted-launcher-in-front-of-hapi.md)).
- Reads synthetic patients from [synthetic-cohort](https://github.com/djwirz/synthetic-cohort) and day-by-day adherence from [late-sync](https://github.com/djwirz/late-sync) (a fixture of its output until it exists, [ADR 0005](docs/adr/0005-fixture-of-late-sync-output.md)).
- Draws confirmed, provisional and unknown days differently, with each sensor's last sync ([ADR 0004](docs/adr/0004-three-day-states-and-the-last-sync.md)).
- A short descriptive summary built on [FHIR over MCP](https://github.com/djwirz/fhir-over-mcp), with a reference for each claim and an eval suite ([ADR 0006](docs/adr/0006-descriptive-summary-on-fhir-over-mcp.md)).

Design: [docs/spec.md](docs/spec.md).
