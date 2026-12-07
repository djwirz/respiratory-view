"""Logs, a trace per summary and a few counters (spec §10, ADR 0017).

Logs are one JSON object a line, with a request id, using fhir-over-mcp's formatter. Nothing is
exported unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set; the exporters read it and their headers
from the standard variables, so no token passes through this code. Without it the instruments
do nothing and the logs are all there is.

What is recorded: the request id, the outcome, counts, timings, the cost, the model and the
prompt version. Never: the bearer token, the patient id, the summary text or a FHIR body.
"""

from __future__ import annotations

import logging
import os
import socket
import sys
from collections.abc import Mapping
from contextvars import ContextVar

from fhir_over_mcp.telemetry import JsonFormatter
from opentelemetry import metrics, trace
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.trace import TracerProvider

SERVICE = "respiratory-view-summary"

request_id: ContextVar[str] = ContextVar("request_id", default="-")

tracer = trace.get_tracer("respiratory_view_summary")
_meter = metrics.get_meter("respiratory_view_summary")
summaries = _meter.create_counter("respiratory_view.summary.requests")
claims_dropped = _meter.create_counter("respiratory_view.summary.claims_dropped")
checks_failed = _meter.create_counter("respiratory_view.summary.checks_failed")
summary_seconds = _meter.create_histogram("respiratory_view.summary.duration", unit="s")
summary_cost = _meter.create_counter("respiratory_view.summary.cost", unit="USD")

_providers: list[TracerProvider | MeterProvider] = []


class RequestJsonFormatter(JsonFormatter):
    """fhir-over-mcp's JSON line, plus the id of the request being served."""

    def format(self, record: logging.LogRecord) -> str:
        fields = dict(getattr(record, "fields", {}))
        fields.setdefault("request_id", request_id.get())
        record.fields = fields
        return super().format(record)


def configure_logging(level: int = logging.INFO) -> None:
    """JSON lines on stdout for this service and for uvicorn's own loggers."""
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(RequestJsonFormatter())
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level)


def setup(environ: Mapping[str, str] = os.environ) -> bool:
    """Start exporting, if there is somewhere to export to. Safe to call twice."""
    if _providers:
        return True
    if not environ.get("OTEL_EXPORTER_OTLP_ENDPOINT"):
        return False
    from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
    from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
    from opentelemetry.sdk.resources import Resource
    from opentelemetry.sdk.trace.export import BatchSpanProcessor

    resource = Resource.create(
        {
            "service.name": SERVICE,
            "service.instance.id": f"{socket.gethostname()}:{os.getpid()}",
            "deployment.environment": environ.get("DEPLOYMENT_ENVIRONMENT") or "local",
        }
    )
    traces = TracerProvider(resource=resource)
    traces.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    readings = MeterProvider(
        resource=resource, metric_readers=[PeriodicExportingMetricReader(OTLPMetricExporter())]
    )
    trace.set_tracer_provider(traces)
    metrics.set_meter_provider(readings)
    _providers.extend([traces, readings])
    return True
