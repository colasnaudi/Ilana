import fakeredis
import pytest
from api.deps import get_engine, get_redis
from api.main import create_app
from fastapi.testclient import TestClient
from sqlalchemy import create_engine


class _BrokenEngine:
    def connect(self):
        raise ConnectionError("base injoignable")


@pytest.fixture
def client_factory():
    def make(engine, redis):
        app = create_app()
        app.dependency_overrides[get_engine] = lambda: engine
        app.dependency_overrides[get_redis] = lambda: redis
        return TestClient(app)

    return make


def test_health_degraded_when_db_down(client_factory):
    client = client_factory(_BrokenEngine(), fakeredis.FakeRedis())
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "degraded"
    assert body["services"]["database"]["status"] == "error"
    assert body["services"]["redis"]["status"] == "ok"
    assert body["services"]["worker"]["status"] == "error"


def test_health_reports_versions(client_factory):
    # SQLite n'a pas PostGIS : la sonde base échoue proprement, le reste répond.
    client = client_factory(create_engine("sqlite://"), fakeredis.FakeRedis())
    body = client.get("/health").json()
    assert body["version"]
    assert body["pipeline_version"]


def test_openapi_available(client_factory):
    client = client_factory(_BrokenEngine(), fakeredis.FakeRedis())
    assert "/health" in client.get("/openapi.json").json()["paths"]
