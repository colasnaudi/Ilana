# Contexte de build : racine du dépôt (workspace uv).
# rasterio, shapely, pyproj et laspy/lazrs sont distribués en wheels (GDAL inclus) ;
# seule libexpat manque dans l'image slim (requise par le GDAL embarqué de rasterio).
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.12 /uv /usr/local/bin/uv

ENV UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 UV_PROJECT_ENVIRONMENT=/opt/venv PATH="/opt/venv/bin:$PATH"
WORKDIR /app

COPY pyproject.toml uv.lock ./
COPY packages/core/pyproject.toml packages/core/pyproject.toml
COPY packages/geodata/pyproject.toml packages/geodata/pyproject.toml
COPY packages/db/pyproject.toml packages/db/pyproject.toml
COPY apps/api/pyproject.toml apps/api/pyproject.toml
COPY apps/worker/pyproject.toml apps/worker/pyproject.toml
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --package sylva-worker --no-install-workspace

COPY packages/core packages/core
COPY packages/geodata packages/geodata
COPY packages/db packages/db
COPY shared/config shared/config
COPY apps/worker apps/worker
COPY data/samples data/samples
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --package sylva-worker

CMD ["python", "-m", "worker.main"]
