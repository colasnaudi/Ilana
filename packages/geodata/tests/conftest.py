import json
from collections.abc import Callable
from pathlib import Path

import httpx
import pytest
from sylva_geodata.settings import GeodataSettings

FIXTURES = Path(__file__).parent / "fixtures"
REPO = Path(__file__).resolve().parents[3]
SAMPLES = REPO / "data" / "samples"
SAMPLE_IDU = "400940000B0141"


def load_fixture(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text())


@pytest.fixture
def settings(tmp_path) -> GeodataSettings:
    return GeodataSettings(cache_dir=tmp_path / "cache", samples_dir=SAMPLES, offline=False)


@pytest.fixture
def recorder() -> Callable[[Callable[[httpx.Request], httpx.Response]], tuple]:
    """Crée un transport simulé qui enregistre les requêtes reçues."""

    def make(handler):
        calls: list[httpx.Request] = []

        def wrapped(request: httpx.Request) -> httpx.Response:
            calls.append(request)
            return handler(request)

        return httpx.MockTransport(wrapped), calls

    return make
