"""Schémas Pydantic partagés entre l'API et le worker."""

from typing import Literal

from pydantic import BaseModel

ServiceState = Literal["ok", "error"]


class ServiceStatus(BaseModel):
    status: ServiceState
    detail: str | None = None


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    version: str
    pipeline_version: str
    services: dict[str, ServiceStatus]
