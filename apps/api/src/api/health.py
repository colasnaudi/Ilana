from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends
from redis import Redis
from rq import Worker
from sqlalchemy import Engine, text
from sylva_core import APP_VERSION, PIPELINE_VERSION
from sylva_core.schemas import HealthResponse, ServiceStatus

from api.deps import get_engine, get_redis

router = APIRouter(tags=["système"])


def _probe(fn: Callable[[], str | None]) -> ServiceStatus:
    try:
        return ServiceStatus(status="ok", detail=fn())
    except Exception as exc:  # un service indisponible ne doit pas faire échouer /health
        return ServiceStatus(status="error", detail=f"{type(exc).__name__}: {exc}"[:300])


@router.get("/health", response_model=HealthResponse)
def health(
    engine: Annotated[Engine, Depends(get_engine)],
    redis: Annotated[Redis, Depends(get_redis)],
) -> HealthResponse:
    def check_db() -> str:
        with engine.connect() as conn:
            return "PostGIS " + conn.execute(text("SELECT postgis_lib_version()")).scalar_one()

    def check_redis() -> str:
        redis.ping()
        return "ping ok"

    def check_worker() -> str:
        n = Worker.count(connection=redis)
        if n == 0:
            raise RuntimeError("aucun worker connecté")
        return f"{n} worker(s)"

    services = {
        "database": _probe(check_db),
        "redis": _probe(check_redis),
        "worker": _probe(check_worker),
    }
    status = "ok" if all(s.status == "ok" for s in services.values()) else "degraded"
    return HealthResponse(
        status=status, version=APP_VERSION, pipeline_version=PIPELINE_VERSION, services=services
    )
