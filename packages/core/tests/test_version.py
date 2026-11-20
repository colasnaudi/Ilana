import re

from sylva_core import APP_VERSION, PIPELINE_VERSION
from sylva_core.schemas import HealthResponse, ServiceStatus


def test_versions_are_semver():
    for v in (APP_VERSION, PIPELINE_VERSION):
        assert re.fullmatch(r"\d+\.\d+\.\d+", v)


def test_health_schema_roundtrip():
    h = HealthResponse(
        status="ok",
        version=APP_VERSION,
        pipeline_version=PIPELINE_VERSION,
        services={"database": ServiceStatus(status="ok")},
    )
    assert HealthResponse.model_validate_json(h.model_dump_json()) == h
