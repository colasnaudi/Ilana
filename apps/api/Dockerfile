# Contexte de build : racine du dépôt (workspace uv).
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.12 /uv /usr/local/bin/uv

ENV UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 UV_PROJECT_ENVIRONMENT=/opt/venv PATH="/opt/venv/bin:$PATH"
WORKDIR /app

# Dépendances d'abord (couche mise en cache tant que le lockfile ne change pas).
COPY pyproject.toml uv.lock ./
COPY packages/core/pyproject.toml packages/core/pyproject.toml
COPY packages/geodata/pyproject.toml packages/geodata/pyproject.toml
COPY packages/db/pyproject.toml packages/db/pyproject.toml
COPY apps/api/pyproject.toml apps/api/pyproject.toml
COPY apps/worker/pyproject.toml apps/worker/pyproject.toml
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --package sylva-api --no-install-workspace

COPY packages/core packages/core
COPY packages/geodata packages/geodata
COPY packages/db packages/db
COPY shared/config shared/config
COPY apps/api apps/api
COPY apps/worker/pyproject.toml apps/worker/pyproject.toml
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --package sylva-api

EXPOSE 8000
COPY data/samples data/samples

# Migrations appliquées au démarrage, puis serveur.
CMD ["sh", "-c", "python -m sylva_db.migrate && uvicorn api.main:app --host 0.0.0.0 --port 8000"]
