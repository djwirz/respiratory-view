# Respiratory view

A SMART on FHIR app for clinicians that shows an asthma or COPD patient's controller and rescue inhaler use and lung-function readings, and says how much of that data has actually arrived. A day with no sync is drawn as "not known", never as zero.

**Status:** building. Design: [artifact spec](docs/artifact-spec.md), [spec](docs/spec.md) and [decisions](docs/adr/). A patient launched from a SMART launcher shows controller and rescue strips: confirmed, provisional and not-known days drawn differently, with figures that say how many days they rest on.

![Controller and rescue strips for one synthetic patient](docs/media/strips.png)

Lung function (points only, no verdicts), a day-by-day detail, the last sync (once late-sync reports it) and "updated since you last looked" marks are in. Slice 4a adds the summary: a service that reads the launched patient through [fhir-over-mcp](https://github.com/djwirz/fhir-over-mcp), a box under the strips that shows only figures it can find and count itself, and evals with free baselines. No model run has been done yet and no results are claimed: that is slice 4b, by hand, with a cost cap. With no key the box says the summary is unavailable.

![Lung function, the strips and a selected day's detail](docs/media/lung-and-detail.png) Run it: [docs/running-locally.md](docs/running-locally.md).

**Not a medical device and gives no clinical advice.** Synthetic patients only. It describes what a record shows; it does not predict risk or events, and has no location features or alerts shared between patients ([ADR 0007](docs/adr/0007-patent-awareness.md); not legal advice).

## The idea
- Launched from a self-hosted SMART launcher in front of a local HAPI server ([ADR 0003](docs/adr/0003-self-hosted-launcher-in-front-of-hapi.md)).
- Reads synthetic patients from [synthetic-cohort](https://github.com/djwirz/synthetic-cohort) and day-by-day adherence from [late-sync](https://github.com/djwirz/late-sync) (a pinned snapshot of its real export for now, [ADR 0009](docs/adr/0009-pinned-snapshot-of-late-sync-export.md)).
- Draws confirmed, provisional and unknown days differently, with each sensor's last sync ([ADR 0004](docs/adr/0004-three-day-states-and-the-last-sync.md), [ADR 0010](docs/adr/0010-calendar-grid-and-figures-from-confirmed-days.md)).
- A short descriptive summary built on [FHIR over MCP](https://github.com/djwirz/fhir-over-mcp), with a reference for each claim and an eval suite ([ADR 0006](docs/adr/0006-descriptive-summary-on-fhir-over-mcp.md)).

Design: [docs/spec.md](docs/spec.md).
