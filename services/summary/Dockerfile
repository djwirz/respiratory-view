# The summary service (ADR 0013). Build from the repo root:
#   docker build -f services/summary/Dockerfile .
# Two stages: git is needed to fetch the fhir-over-mcp dependency, and is not kept.
FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016 AS build
RUN apt-get update && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir uv==0.13.9
WORKDIR /src
COPY pyproject.toml uv.lock .python-version ./
COPY tools tools
COPY services services
COPY evals evals
# The venv is built where it will run: its console scripts name their interpreter by absolute path.
ENV UV_PROJECT_ENVIRONMENT=/opt/venv
RUN uv sync --frozen --no-dev --no-editable --no-cache

FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
RUN useradd --create-home --uid 10001 service
COPY --from=build /opt/venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1
USER service
# The key, when there is one, comes from the environment at run time (never baked in).
EXPOSE 8000
CMD ["python", "-m", "respiratory_view_summary"]
