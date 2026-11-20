import json

import httpx
import pytest
from conftest import SAMPLE_IDU, SAMPLES, load_fixture
from sylva_geodata.cadastre import (
    ApiCartoCadastre,
    OfflineCadastre,
    normalize_numero,
    normalize_section,
)
from sylva_geodata.http import SourceError


@pytest.mark.parametrize(("raw", "expected"), [("B", "0B"), ("ab", "AB"), (" 0c ", "0C")])
def test_normalize_section(raw, expected):
    assert normalize_section(raw) == expected


@pytest.mark.parametrize(("raw", "expected"), [("141", "0141"), (7, "0007"), ("0126", "0126")])
def test_normalize_numero(raw, expected):
    assert normalize_numero(raw) == expected


@pytest.mark.parametrize("bad", ["", "ABC"])
def test_normalize_section_rejects(bad):
    with pytest.raises(ValueError):
        normalize_section(bad)


def test_search_builds_normalized_query(settings, recorder):
    transport, calls = recorder(
        lambda r: httpx.Response(200, json=load_fixture("apicarto_parcelle_40094_0B_0141.json"))
    )
    parcel = ApiCartoCadastre(settings, transport).search("40094", "b", "141")
    assert calls[0].url.params["section"] == "0B"
    assert calls[0].url.params["numero"] == "0141"
    assert parcel is not None
    assert parcel.idu == SAMPLE_IDU
    assert parcel.commune == "Escource"
    assert parcel.geometry["type"] == "MultiPolygon"


def test_search_not_found(settings, recorder):
    transport, _ = recorder(
        lambda r: httpx.Response(200, json=load_fixture("apicarto_parcelle_vide.json"))
    )
    assert ApiCartoCadastre(settings, transport).search("40094", "0B", "9999") is None


def test_at_sends_geojson_point(settings, recorder):
    transport, calls = recorder(
        lambda r: httpx.Response(200, json=load_fixture("apicarto_parcelle_40094_0B_0141.json"))
    )
    ApiCartoCadastre(settings, transport).at(-1.0563, 44.1955)
    assert json.loads(calls[0].url.params["geom"]) == {
        "type": "Point",
        "coordinates": [-1.0563, 44.1955],
    }


def test_server_error_raises_source_error(settings, recorder):
    transport, _ = recorder(lambda r: httpx.Response(503, text="indisponible"))
    with pytest.raises(SourceError, match="API Carto"):
        ApiCartoCadastre(settings, transport).search("40094", "0B", "0141")


def test_offline_cadastre():
    client = OfflineCadastre(SAMPLES)
    parcel = client.search("40094", "B", "141")
    assert parcel is not None and parcel.idu == SAMPLE_IDU
    lon, lat = parcel.geometry["coordinates"][0][0][0]
    assert client.at(lon, lat) is not None
    assert client.at(2.35, 48.85) is None
