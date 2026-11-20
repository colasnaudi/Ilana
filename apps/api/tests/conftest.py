"""Fixtures : vraie base PostGIS (base dédiée sylva_test), Redis simulé, données hors ligne.

Sans base joignable, les tests qui en dépendent sont ignorés, sauf si SYLVA_REQUIRE_DB=1
(cas de la CI, où l'absence de base doit faire échouer).
"""

import os
from pathlib import Path

import fakeredis
import pytest
from api.deps import (
    get_async_redis,
    get_bdforet,
    get_cadastre,
    get_engine,
    get_queue,
    get_redis,
)
from api.main import create_app
from fastapi.testclient import TestClient
from rq import Queue
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import OperationalError
from sylva_db.migrate import upgrade
from sylva_geodata.bdforet import OfflineBDForet
from sylva_geodata.cadastre import OfflineCadastre
from sylva_geodata.lidar import OfflineLidar

REPO = Path(__file__).resolve().parents[3]
SAMPLES = REPO / "data" / "samples"
TEST_DB_URL = os.environ.get(
    "SYLVA_TEST_DATABASE_URL", "postgresql+psycopg://sylva:sylva@localhost:5433/sylva_test"
)


@pytest.fixture(scope="session")
def db_engine():
    url = make_url(TEST_DB_URL)
    admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    try:
        with admin.connect() as c:
            exists = c.execute(
                text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": url.database}
            ).scalar()
            if not exists:
                c.execute(text(f'CREATE DATABASE "{url.database}"'))
    except OperationalError as exc:
        if os.environ.get("SYLVA_REQUIRE_DB") == "1":
            raise
        pytest.skip(f"PostGIS de test injoignable ({url.host}:{url.port}) : {exc.orig}")
    finally:
        admin.dispose()
    upgrade(TEST_DB_URL)
    engine = create_engine(TEST_DB_URL)
    yield engine
    engine.dispose()


@pytest.fixture
def db(db_engine):
    with db_engine.begin() as c:
        c.execute(text("TRUNCATE trees, estimations, runs CASCADE"))
    return db_engine


@pytest.fixture
def redis_pair():
    server = fakeredis.FakeServer()
    return fakeredis.FakeRedis(server=server), fakeredis.FakeAsyncRedis(server=server)


@pytest.fixture
def lidar():
    return OfflineLidar(SAMPLES)


@pytest.fixture
def client(db, redis_pair):
    sync, async_ = redis_pair
    app = create_app()
    app.dependency_overrides.update(
        {
            get_engine: lambda: db,
            get_redis: lambda: sync,
            get_async_redis: lambda: async_,
            get_queue: lambda: Queue("sylva", connection=sync),
            get_cadastre: lambda: OfflineCadastre(SAMPLES),
            get_bdforet: lambda: OfflineBDForet(SAMPLES),
        }
    )
    with TestClient(app) as c:
        yield c
